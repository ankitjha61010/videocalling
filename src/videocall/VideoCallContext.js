import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AgoraRTC from 'agora-rtc-sdk-ng';
import VirtualBackgroundExtension from 'agora-extension-virtual-background';
import { CallRoomManager } from './CallRoomManager';

let vbExtension = null;
try {
  vbExtension = new VirtualBackgroundExtension();
  AgoraRTC.registerExtensions([vbExtension]);
} catch (e) {
  console.warn('[videocall] VirtualBackgroundExtension register failed', e);
}

const SPEAK_ON_THRESHOLD = 12;
const SPEAK_OFF_THRESHOLD = 6;
const SPEAK_HOLD_MS = 1100;
const SPEAK_SWITCH_MARGIN = 6;

const VideoCallContext = createContext(null);

function randomChannelCode() {
  return 'MEET-' + Math.floor(1000 + Math.random() * 9000);
}

// A rejected Agora SDK promise is already handled fine by a plain try/catch — this is for the
// other failure mode: a call that never settles at all (a stalled connection, a device the OS
// has stopped responding to), which a bare await just blocks on forever. A genuine rejection
// still propagates immediately and reaches the caller's catch (so real errors stay visible/
// loggable) — only a hang gets given up on, resolving instead of rejecting after `ms`, since
// there's nothing informative to report about a call that simply never came back.
function withTimeout(promise, ms) {
  let timeoutId;
  const giveUp = new Promise((resolve) => {
    timeoutId = setTimeout(resolve, ms);
  });
  return Promise.race([promise, giveUp]).finally(() => clearTimeout(timeoutId));
}

// client.subscribe() can fail transiently — network jitter, a brief reconnect, a timing race
// right as the remote peer publishes — with nothing wrong on the remote peer's end at all. A
// bare try/catch around it used to swallow that failure completely, leaving hasAudio stuck at
// false forever: the remote tile shows the mic-off icon indefinitely even though the other
// person never muted and their mic permission is fine. Retrying a couple of times before giving
// up (and actually logging the final failure) turns most of those into a non-event instead of a
// permanent false "muted" indicator.
async function subscribeWithRetry(client, user, mediaType, attempts = 3) {
  for (let i = 0; i < attempts; i++) {
    try {
      await client.subscribe(user, mediaType);
      return true;
    } catch (err) {
      if (i === attempts - 1) {
        console.warn(`[videocall] subscribe(${mediaType}) failed for uid ${user.uid} after ${attempts} attempts:`, err.message);
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * (i + 1)));
    }
  }
  return false;
}

// Requests the mic and camera as two independent getUserMedia calls instead of Agora's combined
// createMicrophoneAndCameraTracks(), which rejects atomically if either one fails. On mobile the
// camera is by far the flakier of the two (busy device, unsupported resolution/facingMode,
// momentarily still initializing) — under the combined call, a camera-only glitch was silently
// throwing away a perfectly good microphone grant too, leaving that participant joined with no
// mic despite having actually approved the permission prompt. Independent calls let a mic succeed
// on its own regardless of what the camera does, and let us tell the two failure modes apart for
// the user instead of one generic "camera/microphone" error.
async function createLocalTracks(micId, cameraId) {
  const audioConfig = {
    AEC: true, // Acoustic Echo Cancellation
    AGC: true, // Automatic Gain Control
    ANS: true, // Automatic Noise Suppression
  };
  if (micId) {
    audioConfig.microphoneId = micId;
  }

  const videoConfig = {
    encoderConfig: {
      width: 1280,
      height: 720,
      frameRate: 30,
      bitrateMin: 1000,
      bitrateMax: 2500,
    },
    optimizationMode: 'detail',
  };
  if (cameraId) {
    videoConfig.cameraId = cameraId;
  }

  const [audioResult, videoResult] = await Promise.allSettled([
    AgoraRTC.createMicrophoneAudioTrack(audioConfig),
    AgoraRTC.createCameraVideoTrack(videoConfig).catch(() =>
      AgoraRTC.createCameraVideoTrack(cameraId ? { cameraId } : undefined)
    ),
  ]);

  return {
    audioTrack: audioResult.status === 'fulfilled' ? audioResult.value : null,
    videoTrack: videoResult.status === 'fulfilled' ? videoResult.value : null,
    audioError: audioResult.status === 'rejected' ? audioResult.reason : null,
    videoError: videoResult.status === 'rejected' ? videoResult.reason : null,
  };
}

export function VideoCallProvider({ children }) {
  const clientRef = useRef(null);
  const localAudioTrackRef = useRef(null);
  const localVideoTrackRef = useRef(null);
  const screenTrackRef = useRef(null);
  const screenShareStartedAtRef = useRef(0);
  const callManagerRef = useRef(null);
  const vbProcessorRef = useRef(null);
  const localVideoElRef = useRef(null);
  const [virtualBackground, setVirtualBackground] = useState({ id: 'none', label: 'None', type: 'none' });
  const [customBgUrl, setCustomBgUrl] = useState('');

  const applyWasmVirtualBackground = useCallback(async (bgConfig, customUrl) => {
    const videoTrack = localVideoTrackRef.current;
    if (!videoTrack || !vbExtension) return;

    try {
      if (!vbProcessorRef.current) {
        const processor = vbExtension.createProcessor();
        await processor.init();
        videoTrack.pipe(processor).pipe(videoTrack.processorDestination);
        vbProcessorRef.current = processor;
      }

      const processor = vbProcessorRef.current;
      const type = bgConfig?.type || 'none';

      if (type === 'none') {
        await processor.disable();
      } else if (type === 'transparent') {
        await processor.setOptions({ type: 'blur', blurDegree: 2 });
        await processor.enable();
      } else if (type === 'image' || type === 'custom') {
        const src = type === 'custom' ? (customUrl || customBgUrl) : bgConfig.url;
        if (!src) return;
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = src;
        img.onload = async () => {
          try {
            await processor.setOptions({ type: 'img', source: img });
            await processor.enable();
          } catch (e) {
            console.warn('[videocall] vb processor setOptions failed', e);
          }
        };
      }
    } catch (err) {
      console.warn('[videocall] applyWasmVirtualBackground error:', err);
    }
  }, [customBgUrl]);

  const handleBgChange = useCallback((preset) => {
    setVirtualBackground(preset);
    applyWasmVirtualBackground(preset, customBgUrl);
  }, [applyWasmVirtualBackground, customBgUrl]);

  const handleCustomBgUpload = useCallback((dataUrl) => {
    setCustomBgUrl(dataUrl);
    const customConfig = { id: 'custom', label: 'Custom', type: 'custom' };
    setVirtualBackground(customConfig);
    applyWasmVirtualBackground(customConfig, dataUrl);
  }, [applyWasmVirtualBackground]);

  const [userName, setUserName] = useState(() => {
    try {
      return localStorage.getItem('videocall_username') || `User_${Math.floor(100 + Math.random() * 900)}`;
    } catch {
      return 'User';
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('videocall_username', userName);
    } catch {}
  }, [userName]);

  // Stable per-tab numeric uid — Agora requires a 32-bit unsigned int, and the token requested
  // for a join must be minted for this exact uid.
  const [localUid] = useState(() => Math.floor(1000 + Math.random() * 1e8));
  const localUidRef = useRef(localUid);

  const [channelName, setChannelName] = useState(null);
  const [isHost, setIsHost] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [isJoined, setIsJoined] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [hasMic, setHasMic] = useState(true);
  const [hasCamera, setHasCamera] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isHandRaised, setIsHandRaised] = useState(false);
  const [reactions, setReactions] = useState([]);
  const [remoteUsers, setRemoteUsers] = useState([]);
  const [participantsMeta, setParticipantsMeta] = useState([]);
  const [speakingUid, setSpeakingUid] = useState(null);
  const speakingUidRef = useRef(null);
  const speakingLevelRef = useRef(0);
  const speakingClearTimerRef = useRef(null);
  const isMicMutedRef = useRef(false);
  useEffect(() => {
    isMicMutedRef.current = isMicMuted;
  }, [isMicMuted]);
  const [chatMessages, setChatMessages] = useState([]);
  // Mobile browsers (iOS Safari, Chrome on Android) block audio playback that isn't triggered by
  // a user gesture — a remote peer's mic audio arrives async via the SDK's own "user-published"
  // event, not a click, so it gets silently blocked there far more often than on desktop. The SDK
  // reports this once via "autoplay-failed"; we surface a "tap to enable sound" banner so the next
  // real tap can unblock it, instead of audio just never being heard with no indication why.
  const [audioBlocked, setAudioBlocked] = useState(false);

  // Device picker (camera / microphone / speaker) — selectable before joining and switchable
  // mid-call. Speaker switching is Chrome/Edge desktop only per the Agora SDK (setPlaybackDevice
  // throws NOT_SUPPORTED elsewhere, including every mobile browser), so `speakers` staying empty
  // on an unsupported browser is what hides that picker in the UI rather than showing a control
  // that would just fail.
  const [devices, setDevices] = useState({ cameras: [], microphones: [], speakers: [] });
  const [selectedCameraId, setSelectedCameraId] = useState(() => {
    try {
      return localStorage.getItem('videocall_camera_id') || '';
    } catch {
      return '';
    }
  });
  const [selectedMicId, setSelectedMicId] = useState(() => {
    try {
      return localStorage.getItem('videocall_mic_id') || '';
    } catch {
      return '';
    }
  });
  const [selectedSpeakerId, setSelectedSpeakerId] = useState(() => {
    try {
      return localStorage.getItem('videocall_speaker_id') || '';
    } catch {
      return '';
    }
  });
  const [isLoadingDevices, setIsLoadingDevices] = useState(false);
  const [deviceError, setDeviceError] = useState('');
  const selectedSpeakerIdRef = useRef(selectedSpeakerId);
  useEffect(() => {
    selectedSpeakerIdRef.current = selectedSpeakerId;
    try {
      if (selectedSpeakerId) localStorage.setItem('videocall_speaker_id', selectedSpeakerId);
    } catch {}
  }, [selectedSpeakerId]);

  // Deafen toggle — silences every remote participant's audio for just this listener, distinct
  // from switchSpeaker's output-*device* selection above. A ref mirror because the
  // user-published handler below (an SDK event callback set up once in ensureClient) needs the
  // current value when a track newly arrives mid-call, not whatever it was at setup time.
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const isSpeakerMutedRef = useRef(false);
  useEffect(() => {
    isSpeakerMutedRef.current = isSpeakerMuted;
  }, [isSpeakerMuted]);
  useEffect(() => {
    try {
      if (selectedCameraId) localStorage.setItem('videocall_camera_id', selectedCameraId);
    } catch {}
  }, [selectedCameraId]);
  useEffect(() => {
    try {
      if (selectedMicId) localStorage.setItem('videocall_mic_id', selectedMicId);
    } catch {}
  }, [selectedMicId]);

  // Enumerating devices with real labels (not just "Camera 1") requires mic/camera permission to
  // already be granted — calling these is what actually triggers that permission prompt, so this
  // doubles as the pre-join permission request. Called once when the lobby mounts, and also
  // creates the actual preview tracks (see below) as part of the same permission grant, rather
  // than triggering a second separate getUserMedia prompt for the live camera preview.
  const loadDevices = useCallback(async () => {
    setIsLoadingDevices(true);
    setDeviceError('');
    try {
      const [cameras, microphones] = await Promise.all([AgoraRTC.getCameras(), AgoraRTC.getMicrophones()]);
      // Speaker enumeration is a separate, much less universally supported call — its failure
      // shouldn't block camera/mic selection from working.
      let speakers = [];
      try {
        speakers = await AgoraRTC.getPlaybackDevices();
      } catch {}

      setDevices({ cameras, microphones, speakers });
      const cameraId = cameras.some((d) => d.deviceId === selectedCameraId) ? selectedCameraId : cameras[0]?.deviceId || '';
      const micId = microphones.some((d) => d.deviceId === selectedMicId) ? selectedMicId : microphones[0]?.deviceId || '';
      setSelectedCameraId(cameraId);
      setSelectedMicId(micId);
      setSelectedSpeakerId((prev) => (speakers.some((d) => d.deviceId === prev) ? prev : speakers[0]?.deviceId || ''));

      // Live "what will everyone see/hear" preview, exactly like Google Meet's own pre-join
      // screen — reused as the actual published track once the user hits Start/Join, rather than
      // discarded and re-requested (which would mean asking for camera/mic access twice).
      if (!localVideoTrackRef.current && !localAudioTrackRef.current) {
        const { audioTrack, videoTrack, audioError, videoError } = await createLocalTracks(micId, cameraId);
        localAudioTrackRef.current = audioTrack;
        localVideoTrackRef.current = videoTrack;
        if (audioTrack) {
          setHasMic(true);
        } else {
          setHasMic(false);
          setIsMicMuted(true);
        }

        if (videoTrack) {
          setHasCamera(true);
          if (localVideoElRef.current) {
            try {
              videoTrack.play(localVideoElRef.current);
            } catch {}
          }
        } else {
          setHasCamera(false);
          setIsCameraOff(true);
        }

        // Keep device failures out of the UI banner — the disabled red mic/camera icons already
        // signal missing or blocked hardware without exposing raw Agora errors to users.
        if (audioError) {
          console.warn('[videocall] microphone unavailable:', audioError);
        }
        if (videoError) {
          console.warn('[videocall] camera unavailable:', videoError);
        }
        setDeviceError('');
      }
    } catch (err) {
      console.warn('[videocall] loadDevices error:', err);
      setHasCamera(false);
      setIsCameraOff(true);
      setDeviceError('');
    } finally {
      setIsLoadingDevices(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateRemoteUser = useCallback((uid, patch) => {
    setRemoteUsers((prev) => {
      const idx = prev.findIndex((u) => u.uid === uid);
      if (idx === -1) {
        return [...prev, { uid, videoTrack: null, hasVideo: false, hasAudio: false, ...patch }];
      }
      const next = [...prev];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  }, []);

  const removeRemoteUser = useCallback((uid) => {
    setRemoteUsers((prev) => prev.filter((u) => u.uid !== uid));
  }, []);

  // The lobby/call UI registers whichever DOM node should show the local self-preview — mirrors
  // the "register video container" pattern in MediaPlayerContext, so this stays decoupled from
  // whatever page/layout is currently mounted. Deliberately has no dependency on isCameraOff/
  // screen-share state: every place that actually swaps the active track (toggleCamera,
  // start/stopScreenShare) already re-plays it explicitly, so this only needs to fire once, at
  // mount, rather than replaying on every unrelated state change.
  const registerLocalVideoEl = useCallback((el) => {
    localVideoElRef.current = el;
    const activeTrack = screenTrackRef.current || localVideoTrackRef.current;
    if (el && activeTrack) {
      try {
        activeTrack.play(el);
      } catch {}
    }
  }, []);

  const playLocalVideoIn = useCallback((el) => {
    const activeTrack = screenTrackRef.current || localVideoTrackRef.current;
    if (el && activeTrack) {
      try {
        activeTrack.play(el);
      } catch {}
    }
  }, []);

  const fetchAgoraToken = useCallback(async (channel, uid) => {
    const res = await fetch('/.netlify/functions/agora-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channelName: channel, uid }),
    });

    // Plain `npm start` (webpack-dev-server) doesn't know about Netlify Functions at all, so a
    // POST to this path just falls through to its own 404 HTML page — same known gap as the
    // Post API Man proxy (see apiClient.js's sendViaProxy), just with no client-side fallback
    // possible here, since the whole point of the function is keeping the App Certificate off
    // the client.
    const contentType = res.headers.get('content-type') || '';
    if (res.status === 404 || !contentType.includes('application/json')) {
      throw new Error(
        'The meeting token service isn’t available in this dev server. Run "netlify dev" locally ' +
          '(instead of npm start), or test on the deployed Netlify site.'
      );
    }

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Could not get a meeting token from the server.');
    }
    return data;
  }, []);

  const ensureClient = useCallback(() => {
    if (clientRef.current) return clientRef.current;

    const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'h264' });

    // Fires once, browser-wide, the first time any track's play() is blocked by autoplay policy
    // (overwhelmingly a mobile visitor hearing nothing) — one listener per page load is enough,
    // and ensureClient() itself only runs this block once per session (see the early return above).
    AgoraRTC.on('autoplay-failed', () => setAudioBlocked(true));

    client.on('user-published', async (user, mediaType) => {
      const subscribed = await subscribeWithRetry(client, user, mediaType);
      if (!subscribed) return;

      if (mediaType === 'video') {
        try {
          client.setRemoteVideoStreamType(user.uid, 0);
        } catch {}
        updateRemoteUser(user.uid, { videoTrack: user.videoTrack, hasVideo: true });
      } else if (mediaType === 'audio') {
        if (user.audioTrack) {
          try {
            user.audioTrack.setVolume(isSpeakerMutedRef.current ? 0 : 100);
            await user.audioTrack.play();
          } catch (playErr) {
            console.warn('[videocall] audioTrack.play() error:', playErr);
            setAudioBlocked(true);
          }
        }
        if (selectedSpeakerIdRef.current) {
          try {
            await user.audioTrack?.setPlaybackDevice(selectedSpeakerIdRef.current);
          } catch {
            // Speaker switching is Chrome/Edge desktop only — silently keep the OS default
            // output everywhere else rather than surfacing an error for something cosmetic.
          }
        }
        updateRemoteUser(user.uid, { hasAudio: true, audioTrack: user.audioTrack });
      }
    });

    client.on('user-unpublished', (user, mediaType) => {
      if (mediaType === 'video') {
        updateRemoteUser(user.uid, { videoTrack: null, hasVideo: false });
      } else if (mediaType === 'audio') {
        updateRemoteUser(user.uid, { hasAudio: false });
      }
    });

    client.on('user-joined', (user) => {
      updateRemoteUser(user.uid, {});
    });

    client.on('user-left', (user) => {
      removeRemoteUser(user.uid);
      if (Number(speakingUidRef.current) === Number(user.uid)) {
        if (speakingClearTimerRef.current) {
          clearTimeout(speakingClearTimerRef.current);
          speakingClearTimerRef.current = null;
        }
        speakingUidRef.current = null;
        speakingLevelRef.current = 0;
        setSpeakingUid(null);
      }
    });

    // Fires for a REMOTE peer calling setEnabled() on their own camera track (see toggleCamera
    // below) — the track stays published, so this (not user-unpublished) is how we learn a
    // remote tile should show an avatar placeholder instead of a frozen last frame.
    client.on('user-info-updated', (uid, msg) => {
      if (msg === 'disable-local-video') updateRemoteUser(uid, { hasVideo: false });
      if (msg === 'enable-local-video') updateRemoteUser(uid, { hasVideo: true });
    });

    // Active-speaker highlight with hysteresis + hold timer so natural pauses between words
    // don't cause the speaking border to blink on and off every ~200ms SDK tick.
    client.enableAudioVolumeIndicator();
    client.on('volume-indicator', (volumes) => {
      const normalized = volumes
        .map((v) => ({
          uid: Number(v.uid) === 0 ? Number(localUidRef.current) : Number(v.uid),
          level: v.level || 0,
        }))
        .filter((v) => !(v.uid === Number(localUidRef.current) && isMicMutedRef.current));

      const currentUid = speakingUidRef.current;
      const loudest = normalized.reduce((max, v) => (v.level > (max?.level || 0) ? v : max), null);
      const currentEntry = currentUid !== null ? normalized.find((v) => v.uid === currentUid) : null;
      const currentLevel = currentEntry?.level || 0;

      const setActiveSpeaker = (uid, level) => {
        if (speakingClearTimerRef.current) {
          clearTimeout(speakingClearTimerRef.current);
          speakingClearTimerRef.current = null;
        }
        speakingLevelRef.current = level;
        if (speakingUidRef.current !== uid) {
          speakingUidRef.current = uid;
          setSpeakingUid(uid);
        }
      };

      if (currentUid !== null && currentLevel >= SPEAK_OFF_THRESHOLD) {
        if (
          loudest &&
          loudest.uid !== currentUid &&
          loudest.level >= SPEAK_ON_THRESHOLD &&
          loudest.level >= currentLevel + SPEAK_SWITCH_MARGIN
        ) {
          setActiveSpeaker(loudest.uid, loudest.level);
        } else {
          setActiveSpeaker(currentUid, currentLevel);
        }
        return;
      }

      if (loudest && loudest.level >= SPEAK_ON_THRESHOLD) {
        setActiveSpeaker(loudest.uid, loudest.level);
        return;
      }

      if (currentUid !== null && !speakingClearTimerRef.current) {
        speakingClearTimerRef.current = setTimeout(() => {
          speakingClearTimerRef.current = null;
          speakingUidRef.current = null;
          speakingLevelRef.current = 0;
          setSpeakingUid(null);
        }, SPEAK_HOLD_MS);
      }
    });

    clientRef.current = client;
    return client;
  }, [updateRemoteUser, removeRemoteUser]);

  const joinChannel = useCallback(
    async (code, hostFlag) => {
      setIsJoining(true);
      setJoinError('');
      try {
        const client = ensureClient();
        const { token, appId, uid } = await fetchAgoraToken(code, localUid);

        await client.join(appId, code, token, uid);

        // The lobby's live preview (see loadDevices) already acquired and is holding these
        // tracks — reuse them as-is (mute state included) instead of requesting the camera/mic
        // a second time. Only falls back to a fresh request if the preview never got going.
        let audioTrack = localAudioTrackRef.current;
        let videoTrack = localVideoTrackRef.current;
        if (!audioTrack || !videoTrack) {
          const created = await createLocalTracks(selectedMicId, selectedCameraId);
          audioTrack = audioTrack || created.audioTrack;
          videoTrack = videoTrack || created.videoTrack;
          localAudioTrackRef.current = audioTrack;
          localVideoTrackRef.current = videoTrack;
          // Missing video is fine — join audio-only with the camera off. Missing audio is the one
          // failure worth stopping the join for, since it's the whole point of a call and a
          // silent join with no way to speak is worse than a clear error up front.
          setHasMic(Boolean(audioTrack));
          setHasCamera(Boolean(videoTrack));
          if (!audioTrack) {
            setIsMicMuted(true);
            throw (
              created.audioError ||
              new Error('Could not access your microphone — check your browser/site permissions and try again.')
            );
          }
          if (!videoTrack) setIsCameraOff(true);
        }
        await client.publish([audioTrack, videoTrack].filter(Boolean));

        if (videoTrack && localVideoElRef.current) {
          try {
            videoTrack.play(localVideoElRef.current);
          } catch {}
        }

        const manager = new CallRoomManager(code, uid, userName, hostFlag);
        manager.subscribe(setParticipantsMeta);
        manager.onMessage((data) => {
          if (data.type === 'CHAT_MESSAGE') {
            setChatMessages((prev) => [...prev, data.payload.message]);
          } else if (data.type === 'REACTION') {
            const item = data.payload?.reaction;
            if (item) {
              setReactions((prev) => [...prev, item]);
              setTimeout(() => {
                setReactions((prev) => prev.filter((r) => r.id !== item.id));
              }, 3000);
            }
          } else if (data.type === 'SCREEN_SHARE_STARTED' && Number(data.senderId) !== Number(uid)) {
            if (screenTrackRef.current) {
              stopScreenShareRef.current();
            }
          }
        });
        callManagerRef.current = manager;

        setChannelName(code);
        setIsHost(hostFlag);
        setIsJoined(true);
      } catch (err) {
        setJoinError(
          err.message || 'Could not join the meeting — check your camera/microphone permissions and try again.'
        );
        try {
          await clientRef.current?.leave();
        } catch {}
      } finally {
        setIsJoining(false);
      }
    },
    [ensureClient, fetchAgoraToken, localUid, userName, selectedMicId, selectedCameraId]
  );

  const startCall = useCallback(
    (customCode) => {
      const cleaned = typeof customCode === 'string' ? customCode.trim().toUpperCase() : '';
      const code = cleaned || randomChannelCode();
      joinChannel(code, true);
      return code;
    },
    [joinChannel]
  );

  const joinCall = useCallback(
    (code) => {
      const cleaned = code.trim().toUpperCase();
      if (!cleaned) return;
      joinChannel(cleaned, false);
    },
    [joinChannel]
  );

  const leaveCall = useCallback(async () => {
    try {
      if (screenTrackRef.current) {
        screenTrackRef.current.close();
        screenTrackRef.current = null;
      }
      // Deliberately NOT closing the local audio/video tracks here — leaving a call drops you
      // back on this same page's lobby, which wants to keep showing your live camera preview
      // (see loadDevices) rather than going blank and having to re-request permissions for the
      // next call. Only the full page unmount below actually releases the camera/mic.
      //
      // Each network call is timeout-guarded: however cleanly (or not) the Agora connection
      // actually tears down, clicking "Leave" must always visibly work — a stalled client.leave()
      // (a dead connection that never resolves or rejects) would otherwise block every line below
      // it forever, leaving the button looking like the click did nothing.
      await withTimeout(localAudioTrackRef.current?.setMuted(false), 3000);
      await withTimeout(localVideoTrackRef.current?.setEnabled(true), 3000);
      if (clientRef.current) {
        await withTimeout(clientRef.current.leave(), 3000);
      }
    } catch (err) {
      console.warn('[videocall] leaveCall teardown error', err);
    }

    if (callManagerRef.current) {
      callManagerRef.current.destroy();
      callManagerRef.current = null;
    }

    if (speakingClearTimerRef.current) {
      clearTimeout(speakingClearTimerRef.current);
      speakingClearTimerRef.current = null;
    }
    speakingUidRef.current = null;
    speakingLevelRef.current = 0;

    setChannelName(null);
    setIsHost(false);
    setIsJoined(false);
    setIsMicMuted(!localAudioTrackRef.current);
    setIsCameraOff(!localVideoTrackRef.current);
    setIsScreenSharing(false);
    setIsHandRaised(false);
    setReactions([]);
    setRemoteUsers([]);
    setParticipantsMeta([]);
    setSpeakingUid(null);
    setChatMessages([]);
    setIsSpeakerMuted(false);
  }, []);

  // A call that keeps the mic/camera live after the user has navigated away from the page would
  // be a real privacy problem, so this always tears the call down on unmount rather than
  // persisting across navigation the way the music player's session does.
  useEffect(() => {
    return () => {
      if (speakingClearTimerRef.current) {
        clearTimeout(speakingClearTimerRef.current);
        speakingClearTimerRef.current = null;
      }
      try {
        screenTrackRef.current?.close();
        localAudioTrackRef.current?.close();
        localVideoTrackRef.current?.close();
        clientRef.current?.leave().catch(() => {});
      } catch {}
      callManagerRef.current?.destroy();
    };
  }, []);

  // Both toggles update UI state optimistically (before the SDK call, not after it resolves) —
  // reflecting the click immediately regardless of whether the underlying hardware call
  // succeeds, rejects, or (the case a plain try/catch can't handle) never settles at all. The
  // SDK call still happens in the background so the real mic/camera stays in sync in the normal
  // case; if it fails, that's logged rather than surfaced, since there's no useful recovery
  // action to offer beyond what the toggle itself already just did.
  const toggleMic = useCallback(async () => {
    if (!localAudioTrackRef.current) return;
    const nextMuted = !isMicMuted;
    setIsMicMuted(nextMuted);
    if (nextMuted && Number(speakingUidRef.current) === Number(localUidRef.current)) {
      if (speakingClearTimerRef.current) {
        clearTimeout(speakingClearTimerRef.current);
        speakingClearTimerRef.current = null;
      }
      speakingUidRef.current = null;
      speakingLevelRef.current = 0;
      setSpeakingUid(null);
    }
    try {
      await withTimeout(localAudioTrackRef.current.setMuted(nextMuted), 4000);
    } catch (err) {
      console.warn('[videocall] toggleMic setMuted failed', err);
    }
  }, [isMicMuted]);

  const toggleCamera = useCallback(async () => {
    const videoTrack = localVideoTrackRef.current;
    if (!videoTrack) return;
    const nextOff = !isCameraOff;
    setIsCameraOff(nextOff);
    try {
      await withTimeout(videoTrack.setEnabled(!nextOff), 4000);
      if (!nextOff && !screenTrackRef.current) {
        if (isJoined && clientRef.current) {
          const alreadyPublished = clientRef.current.localTracks?.some(
            (t) => t === videoTrack || t.getTrackId?.() === videoTrack.getTrackId?.()
          );
          if (!alreadyPublished) {
            await withTimeout(clientRef.current.publish([videoTrack]), 3000);
          }
        }
        if (localVideoElRef.current) {
          videoTrack.play(localVideoElRef.current);
        }
      }
    } catch (err) {
      console.warn('[videocall] toggleCamera setEnabled failed', err);
    }
  }, [isCameraOff, isJoined]);

  // Mid-call device switching. Each just updates the already-published local track in place —
  // no need to leave/rejoin or re-publish, which would visibly drop and restart your stream.
  const switchCamera = useCallback(async (deviceId) => {
    setSelectedCameraId(deviceId);
    if (!localVideoTrackRef.current) return;
    try {
      await localVideoTrackRef.current.setDevice(deviceId);
    } catch {}
  }, []);

  const switchMicrophone = useCallback(async (deviceId) => {
    setSelectedMicId(deviceId);
    if (!localAudioTrackRef.current) return;
    try {
      await localAudioTrackRef.current.setDevice(deviceId);
    } catch {}
  }, []);

  const switchSpeaker = useCallback(
    async (deviceId) => {
      setSelectedSpeakerId(deviceId);
      await Promise.all(
        remoteUsers.map((u) =>
          u.audioTrack?.setPlaybackDevice(deviceId).catch(() => {
            // Unsupported outside Chrome/Edge desktop — same silent no-op as on initial subscribe.
          })
        )
      );
    },
    [remoteUsers]
  );

  const stopScreenShare = useCallback(async () => {
    const client = clientRef.current;
    if (!screenTrackRef.current) return;
    // Same reasoning as leaveCall: an unpublish/publish call that hangs (rather than rejecting)
    // would otherwise block every line after it — including the final setIsScreenSharing(false)
    // that's what actually makes "Stop sharing" do anything visible.
    try {
      if (client) await withTimeout(client.unpublish([screenTrackRef.current]), 3000);
    } catch (err) {
      console.warn('[videocall] stopScreenShare unpublish failed', err);
    }
    try {
      screenTrackRef.current.stop();
    } catch {}
    screenTrackRef.current.close();
    screenTrackRef.current = null;

    if (client && localVideoTrackRef.current && !isCameraOff) {
      try {
        await withTimeout(localVideoTrackRef.current.setEnabled(true), 2000);
        await withTimeout(client.publish([localVideoTrackRef.current]), 3000);
      } catch (err) {
        console.warn('[videocall] stopScreenShare re-publish camera failed, retrying:', err);
        await new Promise((resolve) => setTimeout(resolve, 250));
        try {
          await withTimeout(client.publish([localVideoTrackRef.current]), 3000);
        } catch (retryErr) {
          console.warn('[videocall] stopScreenShare re-publish camera retry failed:', retryErr);
        }
      }
    }

    screenShareStartedAtRef.current = 0;
    setIsScreenSharing(false);
    callManagerRef.current?.updatePresence({ isScreenSharing: false, screenShareStartedAt: 0 });

    // Re-play local camera after React finishes switching out of spotlight layout.
    setTimeout(() => {
      if (localVideoElRef.current && localVideoTrackRef.current && !isCameraOff) {
        try {
          localVideoTrackRef.current.play(localVideoElRef.current);
        } catch {}
      }
    }, 50);
  }, [isCameraOff]);

  // Kept current so the "track-ended" listener below (fired when the user clicks the browser's
  // OWN native "Stop sharing" control, not our UI) always calls the latest version instead of a
  // stale closure from whichever render started the share.
  const stopScreenShareRef = useRef(stopScreenShare);
  useEffect(() => {
    stopScreenShareRef.current = stopScreenShare;
  }, [stopScreenShare]);

  const startScreenShare = useCallback(async () => {
    const client = clientRef.current;
    if (!client) return;

    // Mobile web browsers (iOS Safari, Chrome for Android, mobile WebViews) do not support WebRTC getDisplayMedia screen capture
    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    const hasGetDisplayMedia = !!(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');

    if (isMobile || !hasGetDisplayMedia) {
      alert('Screen sharing is unsupported on mobile browsers. Please join on a Desktop browser (Chrome, Edge, Safari, Firefox) to share your screen. You can still view shared screens and participate in audio/video calls on mobile!');
      return;
    }

    try {
      const screenTrack = await AgoraRTC.createScreenVideoTrack({ encoderConfig: '1080p_1' }, 'disable');
      if (localVideoTrackRef.current) {
        await client.unpublish([localVideoTrackRef.current]);
      }
      await client.publish([screenTrack]);
      screenTrackRef.current = screenTrack;
      screenTrack.on('track-ended', () => stopScreenShareRef.current());
      if (localVideoElRef.current) {
        screenTrack.play(localVideoElRef.current);
      }
      const startedAt = Date.now();
      screenShareStartedAtRef.current = startedAt;
      setIsScreenSharing(true);
      callManagerRef.current?.broadcastMessage('SCREEN_SHARE_STARTED', {
        uid: localUidRef.current,
        startedAt,
      });
      callManagerRef.current?.updatePresence({ isScreenSharing: true, screenShareStartedAt: startedAt });
    } catch (err) {
      console.warn('[videocall] startScreenShare cancelled or failed', err);
    }
  }, []);

  const toggleScreenShare = useCallback(() => {
    return isScreenSharing ? stopScreenShare() : startScreenShare();
  }, [isScreenSharing, stopScreenShare, startScreenShare]);

  // Fallback takeover guard: if another participant's presence reports a newer screen share
  // while this client is sharing (e.g. a missed broadcast packet), auto-stop this share.
  useEffect(() => {
    if (!isScreenSharing || !screenTrackRef.current) return;
    const newerRemoteShare = participantsMeta.find(
      (p) =>
        Number(p.uid) !== Number(localUid) &&
        p.isScreenSharing &&
        (p.screenShareStartedAt || 0) > screenShareStartedAtRef.current
    );
    if (newerRemoteShare) {
      stopScreenShareRef.current();
    }
  }, [isScreenSharing, participantsMeta, localUid]);

  // Video-tile-ready remote list, with display names resolved from the presence side-channel —
  // falls back to a generic label if that hasn't synced yet (e.g. an instant after they join).
  const remoteParticipants = useMemo(
    () =>
      remoteUsers.map((u) => {
        const meta = participantsMeta.find((p) => Number(p.uid) === Number(u.uid));
        return {
          ...u,
          name: meta?.name || `Guest #${u.uid}`,
          isHost: meta?.isHost || false,
          isScreenSharing: meta?.isScreenSharing || false,
          isHandRaised: meta?.isHandRaised || false,
          screenShareStartedAt: meta?.screenShareStartedAt || 0,
        };
      }),
    [remoteUsers, participantsMeta]
  );

  // Called from the "tap to enable sound" banner's onClick — the click itself is the user gesture
  // that lifts the browser's autoplay block, so the SDK's already-pending remote audio starts
  // playing on its own; resumeAudioContext() additionally covers iOS's "interrupted" case (a call
  // or WeChat overlay pausing playback mid-meeting).
  const enableAudioPlayback = useCallback(() => {
    setAudioBlocked(false);
    try {
      clientRef.current?.resumeAudioContext();
    } catch {}
    remoteUsers.forEach((u) => {
      if (u.audioTrack) {
        try {
          u.audioTrack.play();
        } catch {}
      }
    });
  }, [remoteUsers]);

  // Belt-and-suspenders for the same autoplay block: the visible "tap to enable sound" banner
  // depends on the person actually noticing and tapping that one specific button, which on a
  // small mobile screen mid-call is easy to miss entirely — leaving both sides "connected" with
  // neither ever hearing the other, which reads to users as a mic problem even though nothing
  // about their microphone is actually wrong. While blocked, any tap/click anywhere in the call
  // view counts as the unlocking gesture, not just the banner itself.
  useEffect(() => {
    if (!audioBlocked) return undefined;
    const unlock = () => enableAudioPlayback();
    document.addEventListener('click', unlock, { once: true, capture: true });
    document.addEventListener('touchend', unlock, { once: true, capture: true });
    return () => {
      document.removeEventListener('click', unlock, { capture: true });
      document.removeEventListener('touchend', unlock, { capture: true });
    };
  }, [audioBlocked, enableAudioPlayback]);

  // The sender doesn't get their own broadcast back (Supabase's self:false, and the fallback's
  // own explicit self-check) — CallRoomManager.sendChatMessage returns the message it just sent
  // so it can be added to the sender's own list directly, same pattern as PartyRoomManager.
  const sendChatMessage = useCallback((text) => {
    if (!text.trim() || !callManagerRef.current) return;
    const msg = callManagerRef.current.sendChatMessage(text.trim());
    setChatMessages((prev) => [...prev, msg]);
  }, []);

  const toggleHandRaise = useCallback(() => {
    setIsHandRaised((prev) => {
      const next = !prev;
      callManagerRef.current?.updatePresence({ isHandRaised: next });
      return next;
    });
  }, []);

  const sendReaction = useCallback(
    (emoji) => {
      if (!emoji || !callManagerRef.current) return;
      const reaction = {
        id: `react_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        uid: localUidRef.current,
        senderName: userName,
        emoji,
      };
      callManagerRef.current.broadcastMessage('REACTION', { reaction });
      setReactions((prev) => [...prev, reaction]);
      setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== reaction.id));
      }, 3000);
    },
    [userName]
  );

  const toggleSpeaker = useCallback(() => {
    setIsSpeakerMuted((prev) => {
      const next = !prev;
      remoteUsers.forEach((u) => {
        try {
          u.audioTrack?.setVolume(next ? 0 : 100);
        } catch {}
      });
      return next;
    });
  }, [remoteUsers]);

  const value = {
    userName,
    setUserName,
    localUid,
    channelName,
    isHost,
    isJoining,
    isJoined,
    joinError,
    isMicMuted,
    isCameraOff,
    hasMic,
    hasCamera,
    isScreenSharing,
    isHandRaised,
    toggleHandRaise,
    reactions,
    sendReaction,
    remoteParticipants,
    participantsMeta,
    speakingUid,
    registerLocalVideoEl,
    playLocalVideoIn,
    startCall,
    joinCall,
    leaveCall,
    toggleMic,
    toggleCamera,
    toggleScreenShare,
    devices,
    selectedCameraId,
    selectedMicId,
    selectedSpeakerId,
    isLoadingDevices,
    deviceError,
    loadDevices,
    switchCamera,
    switchMicrophone,
    switchSpeaker,
    audioBlocked,
    enableAudioPlayback,
    chatMessages,
    sendChatMessage,
    virtualBackground,
    customBgUrl,
    handleBgChange,
    handleCustomBgUpload,
    isSpeakerMuted,
    toggleSpeaker,
  };

  return <VideoCallContext.Provider value={value}>{children}</VideoCallContext.Provider>;
}

export function useVideoCall() {
  const context = useContext(VideoCallContext);
  if (!context) {
    throw new Error('useVideoCall must be used within a VideoCallProvider');
  }
  return context;
}
