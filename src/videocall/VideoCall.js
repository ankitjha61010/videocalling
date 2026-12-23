import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import { useVideoCall } from './VideoCallContext';
import {
  MicIcon,
  MicOffIcon,
  SpeakerIcon,
  SpeakerOffIcon,
  CameraIcon,
  CameraOffIcon,
  ScreenShareIcon,
  PhoneIcon,
  LinkIcon,
  CheckIcon,
  UsersIcon,
  SettingsIcon,
  XIcon,
  MinimizeIcon,
  ExpandIcon,
  ImageIcon,
  SparklesIcon,
  RocketIcon,
  BanIcon,
  UploadIcon,
  CalendarIcon,
  ClockIcon,
  CopyIcon,
  TrashIcon,
  DownloadIcon,
  ZapIcon,
  BellIcon,
  EditIcon,
  PictureInPictureIcon,
  HandIcon,
  SmileIcon,
} from './icons';
import {
  loadScheduledMeetings,
  createScheduledMeeting,
  updateScheduledMeeting,
  deleteScheduledMeeting,
  getDateAndTimeInputs,
  buildMeetingInviteUrl,
  formatMeetingDateTime,
  formatCountdown,
  getDefaultScheduleSlot,
  getMeetingTimingStatus,
  buildGoogleCalendarUrl,
  downloadMeetingIcs,
  buildInviteSummary,
  loadSentReminders,
  markReminderSent,
  playReminderChime,
  showLocalNotification,
  createReminderWorker,
} from './meetingSchedule';
import './VideoCall.css';

function formatCallDuration(totalSeconds) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function RemoteTile({ user, isSpeaking, onClick, small, pipOpen = false }) {
  const videoRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    const track = user.videoTrack;
    if (!el || !track || !user.hasVideo || pipOpen) return undefined;

    const playTrack = () => {
      try {
        track.play(el);
      } catch { }
    };

    playTrack();
    const timer = setTimeout(playTrack, 60);
    const onVisibilityChange = () => {
      if (!document.hidden) {
        playTrack();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      try {
        track.stop();
      } catch { }
    };
  }, [user.videoTrack, user.hasVideo, pipOpen]);

  return (
    <div className={`vc-tile ${isSpeaking ? 'vc-tile-speaking' : ''} ${small ? 'vc-tile-small' : ''}`} onClick={onClick}>
      <div className="vc-tile-video" ref={videoRef} />
      {!user.hasVideo && (
        <div className="vc-tile-avatar-fallback">
          <span className="vc-avatar-circle">{(user.name || '?').charAt(0).toUpperCase()}</span>
        </div>
      )}
      {user.isHost && <span className="vc-tile-host-badge">HOST</span>}
      {user.isHandRaised && <span className="vc-tile-hand-badge" title="Hand raised">✋</span>}
      <div className="vc-tile-label">
        {!user.hasAudio && (
          <span className="vc-tile-muted-icon" title="Muted">
            <MicOffIcon size={11} />
          </span>
        )}
        <span className="vc-tile-name">{user.name}</span>
      </div>
    </div>
  );
}

export const VIRTUAL_BACKGROUND_PRESETS = [
  { id: 'none', label: 'None', type: 'none' },
  { id: 'transparent', label: 'Transparent', type: 'transparent' },
  { id: 'office', label: 'Modern Office', type: 'image', url: '/backgrounds/office.jpg' },
  { id: 'living', label: 'Cozy Living', type: 'image', url: '/backgrounds/living.jpg' },
  { id: 'neon', label: 'Neon Studio', type: 'image', url: '/backgrounds/neon.jpg' },
  { id: 'nature', label: 'Minimal Nature', type: 'image', url: '/backgrounds/nature.jpg' },
];

function LocalTile({
  className = '',
  registerLocalVideoEl,
  playLocalVideoIn,
  pipOpen = false,
  userName,
  isHost,
  isMicMuted,
  isCameraOff,
  isScreenSharing,
  isHandRaised = false,
  isSpeaking,
  onClick,
  small,
}) {
  const localElRef = useRef(null);

  const setRefs = useCallback(
    (el) => {
      localElRef.current = el;
      registerLocalVideoEl(el);
    },
    [registerLocalVideoEl]
  );

  useEffect(() => {
    if (!pipOpen && localElRef.current && playLocalVideoIn && (!isCameraOff || isScreenSharing)) {
      playLocalVideoIn(localElRef.current);
    }
  }, [pipOpen, playLocalVideoIn, isCameraOff, isScreenSharing]);

  return (
    <div
      className={`vc-tile vc-tile-local ${className} ${isSpeaking ? 'vc-tile-speaking' : ''} ${small ? 'vc-tile-small' : ''}`}
      onClick={onClick}
    >
      <div className="vc-tile-video" ref={setRefs} />
      {isCameraOff && !isScreenSharing && (
        <div className="vc-tile-avatar-fallback">
          <span className="vc-avatar-circle">{(userName || '?').charAt(0).toUpperCase()}</span>
        </div>
      )}
      {isHost && <span className="vc-tile-host-badge">HOST</span>}
      {isHandRaised && <span className="vc-tile-hand-badge" title="Hand raised">✋</span>}
      <div className="vc-tile-label">
        {isMicMuted && (
          <span className="vc-tile-muted-icon" title="Muted">
            <MicOffIcon size={11} />
          </span>
        )}
        <span className="vc-tile-name">{userName} (You)</span>
      </div>
    </div>
  );
}

function DeviceSelectFields({
  devices,
  selectedCameraId,
  selectedMicId,
  selectedSpeakerId,
  onCameraChange,
  onMicChange,
  onSpeakerChange,
  isLoadingDevices,
  virtualBackground,
  onBgChange,
  onCustomBgUpload,
}) {
  return (
    <div className="vc-device-fields">
      <div className="vc-device-selects-row">
        <div className="vc-form-group">
          <label className="vc-field-label"><CameraIcon size={14} /> Camera</label>
          <select
            className="vc-text-input"
            value={selectedCameraId}
            onChange={(e) => onCameraChange(e.target.value)}
            disabled={isLoadingDevices || devices.cameras.length === 0}
          >
            {devices.cameras.length === 0 ? (
              <option value="">{isLoadingDevices ? 'Detecting devices…' : 'No camera found'}</option>
            ) : (
              devices.cameras.map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || `Camera ${i + 1}`}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="vc-form-group">
          <label className="vc-field-label"><MicIcon size={14} /> Microphone</label>
          <select
            className="vc-text-input"
            value={selectedMicId}
            onChange={(e) => onMicChange(e.target.value)}
            disabled={isLoadingDevices || devices.microphones.length === 0}
          >
            {devices.microphones.length === 0 ? (
              <option value="">{isLoadingDevices ? 'Detecting devices…' : 'No microphone found'}</option>
            ) : (
              devices.microphones.map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || `Microphone ${i + 1}`}
                </option>
              ))
            )}
          </select>
        </div>

        {devices.speakers.length > 0 && (
          <div className="vc-form-group">
            <label className="vc-field-label"><SpeakerIcon size={14} /> Speaker</label>
            <select className="vc-text-input" value={selectedSpeakerId} onChange={(e) => onSpeakerChange(e.target.value)}>
              {devices.speakers.map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || `Speaker ${i + 1}`}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </div>
  );
}

function VirtualBackgroundPicker({ virtualBackground, onBgChange, onCustomBgUpload }) {
  if (!virtualBackground) return null;
  return (
    <div className="vc-form-group vc-bg-group">
      <label className="vc-field-label"><ImageIcon size={14} /> Virtual Background</label>
      <div className="vc-bg-picker-circles">
        {VIRTUAL_BACKGROUND_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`vc-bg-circle-btn ${virtualBackground.id === preset.id ? 'selected' : ''}`}
            onClick={() => onBgChange(preset)}
            title={preset.label}
            style={
              preset.type === 'image'
                ? { backgroundImage: `url(${preset.url})` }
                : undefined
            }
          >
            {preset.type === 'none' && <BanIcon size={14} />}
            {preset.type === 'transparent' && <SparklesIcon size={14} />}
          </button>
        ))}
        <label
          className={`vc-bg-circle-btn custom-upload ${virtualBackground.id === 'custom' ? 'selected' : ''}`}
          title="Upload Custom Background"
        >
          <UploadIcon size={14} />
          <input
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                const reader = new FileReader();
                reader.onload = (event) => {
                  if (event.target?.result) {
                    onCustomBgUpload(event.target.result);
                  }
                };
                reader.readAsDataURL(file);
              }
            }}
          />
        </label>
      </div>
    </div>
  );
}

function PipCallView({
  channelName,
  totalParticipants,
  callDurationText,
  remoteParticipants,
  screenSharingRemote,
  speakingUid,
  userName,
  isMicMuted,
  isCameraOff,
  isScreenSharing,
  hasMic,
  hasCamera,
  toggleMic,
  toggleCamera,
  playLocalVideoIn,
  onBackToTab,
  onLeave,
}) {
  const videoElRef = useRef(null);

  const activeRemote =
    screenSharingRemote ||
    remoteParticipants.find((u) => Number(u.uid) === Number(speakingUid) && u.hasVideo) ||
    remoteParticipants.find((u) => u.hasVideo) ||
    remoteParticipants[0] ||
    null;

  const showRemoteVideo = Boolean(activeRemote && activeRemote.videoTrack && (activeRemote.hasVideo || activeRemote.isScreenSharing));
  const showLocalVideo = !showRemoteVideo && (!isCameraOff || isScreenSharing);
  const displayLabel = activeRemote ? activeRemote.name : `${userName || 'You'} (You)`;
  const displayInitial = (displayLabel || '?').charAt(0).toUpperCase();

  useEffect(() => {
    const el = videoElRef.current;
    if (!el) return undefined;

    if (showRemoteVideo && activeRemote?.videoTrack) {
      try {
        activeRemote.videoTrack.play(el);
      } catch { }
      return undefined;
    }

    if (showLocalVideo) {
      playLocalVideoIn(el);
    }
    return undefined;
  }, [showRemoteVideo, showLocalVideo, activeRemote, playLocalVideoIn]);

  return (
    <div className="vc-pip-shell">
      <div className="vc-pip-header">
        <span className="vc-pip-title">
          <span className="vc-pip-dot" /> #{channelName} · {callDurationText}
        </span>
        <button type="button" className="vc-pip-back-btn" onClick={onBackToTab} title="Return to meeting tab">
          <ExpandIcon size={13} /> Back to tab
        </button>
      </div>

      <div className={`vc-pip-stage ${activeRemote?.isScreenSharing || (showLocalVideo && isScreenSharing) ? 'is-screen' : ''}`}>
        <div className="vc-pip-video" ref={videoElRef} />
        {!showRemoteVideo && !showLocalVideo && (
          <div className="vc-pip-avatar-wrap">
            <span className="vc-pip-avatar">{displayInitial}</span>
          </div>
        )}
        <div className="vc-pip-label">
          <span>{displayLabel}</span>
          <span className="vc-pip-count">{totalParticipants} in call</span>
        </div>
      </div>

      <div className="vc-pip-controls">
        <button
          type="button"
          className={`vc-pip-btn ${isMicMuted || !hasMic ? 'off' : ''}`}
          onClick={toggleMic}
          disabled={!hasMic}
          title={!hasMic ? 'Microphone unavailable' : isMicMuted ? 'Unmute mic' : 'Mute mic'}
        >
          {isMicMuted || !hasMic ? <MicOffIcon size={16} /> : <MicIcon size={16} />}
        </button>
        <button
          type="button"
          className={`vc-pip-btn ${isCameraOff || !hasCamera ? 'off' : ''}`}
          onClick={toggleCamera}
          disabled={!hasCamera}
          title={!hasCamera ? 'Camera unavailable' : isCameraOff ? 'Turn camera on' : 'Turn camera off'}
        >
          {isCameraOff || !hasCamera ? <CameraOffIcon size={16} /> : <CameraIcon size={16} />}
        </button>
        <button type="button" className="vc-pip-btn leave" onClick={onLeave} title="Leave meeting">
          <PhoneIcon size={16} />
        </button>
      </div>
    </div>
  );
}

function VideoCall({ inline = false }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  // VideoCall is mounted globally (see App.js) so it stays alive as a minimized mini-call widget
  // while the user browses other pages after joining — but that also means its effects run on
  // every route, not just the meeting screen. Camera/mic access must only ever be requested here.
  const isMeetingRoute = location.pathname === '/' || location.pathname === '/meeting' || location.pathname === '/video-call';
  const {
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
    loadDevices,
    switchCamera,
    switchMicrophone,
    switchSpeaker,
    audioBlocked,
    enableAudioPlayback,
    chatMessages,
    sendChatMessage,
    virtualBackground,
    handleBgChange,
    handleCustomBgUpload,
    isSpeakerMuted,
    toggleSpeaker,
  } = useVideoCall();

  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [showParticipants, setShowParticipants] = useState(false);
  const [sidePanelTab, setSidePanelTab] = useState('participants');
  const [showSettings, setShowSettings] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [scheduledMeetings, setScheduledMeetings] = useState(() => loadScheduledMeetings());
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [editingMeetingId, setEditingMeetingId] = useState(null);
  const [createdMeeting, setCreatedMeeting] = useState(null);
  const [scheduleForm, setScheduleForm] = useState(() => {
    const slot = getDefaultScheduleSlot();
    return { title: '', date: slot.date, time: slot.time, durationMinutes: 30, notes: '' };
  });
  const [copiedScheduleId, setCopiedScheduleId] = useState(null);
  const [copiedInviteSummary, setCopiedInviteSummary] = useState(false);
  const [showMeetingSharePopup, setShowMeetingSharePopup] = useState(false);
  const [showReactionsMenu, setShowReactionsMenu] = useState(false);
  const [activeReminder, setActiveReminder] = useState(null);
  const [pipContainer, setPipContainer] = useState(null);
  const pipWindowRef = useRef(null);
  const pipOpeningRef = useRef(false);
  const [notificationPermission, setNotificationPermission] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [lobbyNow, setLobbyNow] = useState(() => Date.now());
  const chatScrollRef = useRef(null);
  const prevChatLenRef = useRef(0);

  // Minimized "mini call" widget — floats over whatever's on screen instead of taking the whole
  // viewport, draggable anywhere. `dragPos` stays null (CSS default: bottom-right corner) until
  // the user actually drags it once, then holds explicit pixel coordinates from then on.
  const [isMinimized, setIsMinimized] = useState(false);
  const [dragPos, setDragPos] = useState(null);
  const miniCallRef = useRef(null);
  const dragStateRef = useRef(null);

  const handleDragMove = (e) => {
    if (!dragStateRef.current) return;
    e.preventDefault?.();
    const point = e.touches ? e.touches[0] : e;
    const { offsetX, offsetY, width, height } = dragStateRef.current;
    const x = Math.min(Math.max(0, point.clientX - offsetX), window.innerWidth - width);
    const y = Math.min(Math.max(0, point.clientY - offsetY), window.innerHeight - height);
    setDragPos({ x, y });
  };

  const handleDragEnd = () => {
    dragStateRef.current = null;
    window.removeEventListener('mousemove', handleDragMove);
    window.removeEventListener('mouseup', handleDragEnd);
    window.removeEventListener('touchmove', handleDragMove);
    window.removeEventListener('touchend', handleDragEnd);
  };

  const handleDragStart = (e) => {
    const point = e.touches ? e.touches[0] : e;
    const rect = miniCallRef.current.getBoundingClientRect();
    dragStateRef.current = {
      offsetX: point.clientX - rect.left,
      offsetY: point.clientY - rect.top,
      width: rect.width,
      height: rect.height,
    };
    window.addEventListener('mousemove', handleDragMove);
    window.addEventListener('mouseup', handleDragEnd);
    window.addEventListener('touchmove', handleDragMove, { passive: false });
    window.addEventListener('touchend', handleDragEnd);
  };

  // In case the component unmounts mid-drag (e.g. the call ends while the mouse is still down).
  useEffect(() => () => handleDragEnd(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Prefill from an invite link (?room=CODE) — same pattern as the media player's watch parties.
  useEffect(() => {
    const roomParam = searchParams.get('room');
    if (roomParam && !isJoined) {
      setRoomCodeInput(roomParam);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Detect available cameras/mics/speakers as soon as the user actually reaches the meeting
  // screen — enumerating them is also what triggers the browser's permission prompt and starts
  // the live preview, so this doubles as the pre-join permission request, same as Google Meet's
  // own lobby. Gated on isMeetingRoute since VideoCall is mounted globally (App.js) for every
  // page, not just /meeting — without the gate, camera/mic access would be requested the moment
  // the app loads, regardless of what page the user is on. getUserMedia itself won't re-prompt
  // once permission has already been granted, so this naturally skips the prompt on repeat visits.
  // Guarded by a ref (not just the dep array) because React 18 StrictMode double-invokes effects
  // in development — without it, a second createMicrophoneAndCameraTracks() call could fire before
  // the first one's async work finishes populating the track refs it checks, leaking an orphaned
  // camera/mic stream that nothing ever closes.
  const hasLoadedDevicesRef = useRef(false);
  useEffect(() => {
    if (!isMeetingRoute) return;
    if (hasLoadedDevicesRef.current) return;
    hasLoadedDevicesRef.current = true;
    loadDevices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMeetingRoute]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages]);

  // Only counts messages that arrived while the chat tab wasn't the visible one — opening it
  // (see the effect below) is what clears the count back to zero.
  useEffect(() => {
    const newCount = chatMessages.length - prevChatLenRef.current;
    prevChatLenRef.current = chatMessages.length;
    if (newCount > 0 && !(showParticipants && sidePanelTab === 'chat')) {
      setUnreadChatCount((c) => c + newCount);
    }
  }, [chatMessages, showParticipants, sidePanelTab]);

  useEffect(() => {
    if (showParticipants && sidePanelTab === 'chat') {
      setUnreadChatCount(0);
    }
  }, [showParticipants, sidePanelTab]);

  // Opens the side panel on a given tab — if it's already open on that same tab, toggles it
  // closed instead, so the header buttons act as normal open/close toggles rather than only
  // ever opening.
  const openSidePanel = (tab) => {
    setShowParticipants((isOpen) => {
      if (isOpen && sidePanelTab === tab) return false;
      setSidePanelTab(tab);
      return true;
    });
  };

  const handleSendChatForm = (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    sendChatMessage(chatInput.trim());
    setChatInput('');
  };

  const handleStartCall = () => {
    const code = startCall();
    setShowMeetingSharePopup(true);
    setSearchParams({ room: code });
  };

  const handleJoinScheduledMeeting = (code) => {
    const joinedCode = startCall(code);
    setShowScheduleModal(false);
    setCreatedMeeting(null);
    setShowMeetingSharePopup(true);
    setSearchParams({ room: joinedCode });
  };

  const openScheduleModal = () => {
    const slot = getDefaultScheduleSlot();
    setScheduleForm({ title: '', date: slot.date, time: slot.time, durationMinutes: 30, notes: '' });
    setEditingMeetingId(null);
    setCreatedMeeting(null);
    setCopiedInviteSummary(false);
    setShowScheduleModal(true);
  };

  const openEditScheduleModal = (meeting) => {
    const { date, time } = getDateAndTimeInputs(meeting.scheduledAt);
    setScheduleForm({
      title: meeting.title || '',
      date,
      time,
      durationMinutes: meeting.durationMinutes || 30,
      notes: meeting.notes || '',
    });
    setEditingMeetingId(meeting.id);
    setCreatedMeeting(null);
    setCopiedInviteSummary(false);
    setShowScheduleModal(true);
  };

  const closeScheduleModal = () => {
    setShowScheduleModal(false);
    setEditingMeetingId(null);
    setCreatedMeeting(null);
    setCopiedInviteSummary(false);
  };

  const requestNotificationPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    try {
      const result = await Notification.requestPermission();
      setNotificationPermission(result);
      if (result === 'granted') {
        showLocalNotification({
          title: 'Meeting Reminders Enabled',
          body: 'You will receive local alerts even when working in another tab.',
          tag: 'meetings-reminders-enabled',
        });
      }
      return result;
    } catch {
      return Notification.permission;
    }
  };

  // Register lightweight Service Worker for reliable local OS notifications in background tabs.
  useEffect(() => {
    if (!inline || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return undefined;
    navigator.serviceWorker.register('/sw.js').catch(() => { });

    const onSwMessage = (event) => {
      if (event.data?.type === 'JOIN_MEETING' && event.data.code) {
        setActiveReminder(null);
        handleJoinScheduledMeeting(event.data.code);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inline]);

  // Update browser tab title when a reminder is active so it stands out from other tabs.
  useEffect(() => {
    if (!activeReminder) return undefined;
    const prevTitle = document.title;
    document.title = `🔔 ${activeReminder.meeting.title} (${activeReminder.meeting.code}) — Meetings`;
    return () => {
      document.title = prevTitle;
    };
  }, [activeReminder]);

  // Live 1s clock for lobby scheduled-meeting countdowns & reminder toast.
  useEffect(() => {
    if (!inline || isJoined || (scheduledMeetings.length === 0 && !activeReminder)) return undefined;
    setLobbyNow(Date.now());
    const timer = setInterval(() => setLobbyNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [inline, isJoined, scheduledMeetings.length, activeReminder]);

  // Check upcoming/live scheduled meetings via an unthrottled Web Worker so reminders fire
  // reliably even when the user is working in another tab.
  useEffect(() => {
    if (!inline || scheduledMeetings.length === 0) return undefined;

    const checkReminders = () => {
      const nowMs = Date.now();
      const sent = loadSentReminders();

      for (const meeting of scheduledMeetings) {
        if (isJoined && channelName === meeting.code) continue;
        const startMs = new Date(meeting.scheduledAt).getTime();
        if (Number.isNaN(startMs)) continue;

        const diffMs = startMs - nowMs;
        let phase = null;
        if (diffMs <= 0 && diffMs >= -10 * 60 * 1000) {
          phase = 'live';
        } else if (diffMs > 0 && diffMs <= 5 * 60 * 1000) {
          phase = 'soon';
        }

        if (!phase || sent[`${meeting.id}:${phase}`]) continue;

        markReminderSent(meeting.id, phase);
        const minutesLeft = Math.max(1, Math.ceil(diffMs / 60000));
        setActiveReminder({ meeting, phase, minutesLeft });
        playReminderChime();

        const titleText =
          phase === 'live'
            ? `Meeting starting now: ${meeting.title}`
            : `Meeting in ${minutesLeft} min: ${meeting.title}`;

        showLocalNotification({
          title: titleText,
          body: `Code: ${meeting.code} · Click to join`,
          tag: `${meeting.id}-${phase}`,
          code: meeting.code,
          onClick: () => {
            setActiveReminder(null);
            handleJoinScheduledMeeting(meeting.code);
          },
        });
        break;
      }
    };

    checkReminders();
    const stopWorker = createReminderWorker(checkReminders, 5000);
    const onVisibilityChange = () => checkReminders();
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      stopWorker();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inline, scheduledMeetings, isJoined, channelName]);

  const handleCreateScheduledMeeting = (e) => {
    e.preventDefault();
    if (!scheduleForm.date || !scheduleForm.time) return;
    if (editingMeetingId) {
      const { meeting, meetings } = updateScheduledMeeting(editingMeetingId, scheduleForm);
      setScheduledMeetings(meetings);
      setEditingMeetingId(null);
      setCreatedMeeting(meeting);
    } else {
      const { meeting, meetings } = createScheduledMeeting(scheduleForm);
      setScheduledMeetings(meetings);
      setCreatedMeeting(meeting);
    }
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      requestNotificationPermission();
    }
  };

  const handleTestNotification = () => {
    playReminderChime();
    showLocalNotification({
      title: 'Meetings — Test Alert',
      body: 'If you see this banner, macOS/browser notifications are working!',
      tag: `meetings-test-${Date.now()}`,
    });
  };

  const handleDeleteScheduledMeeting = (id) => {
    setScheduledMeetings(deleteScheduledMeeting(id));
  };

  const handleCopyScheduledLink = (meeting) => {
    navigator.clipboard?.writeText(buildMeetingInviteUrl(meeting)).catch(() => { });
    setCopiedScheduleId(meeting.id);
    setTimeout(() => setCopiedScheduleId((prev) => (prev === meeting.id ? null : prev)), 2000);
  };

  const handleCopyInviteDetails = (meeting) => {
    navigator.clipboard?.writeText(buildInviteSummary(meeting)).catch(() => { });
    setCopiedInviteSummary(true);
    setTimeout(() => setCopiedInviteSummary(false), 2500);
  };

  const handleJoinCall = (e) => {
    e.preventDefault();
    if (!roomCodeInput.trim()) return;
    joinCall(roomCodeInput);
    setSearchParams({ room: roomCodeInput.trim().toUpperCase() });
  };

  const closePipWindow = useCallback(() => {
    pipOpeningRef.current = false;
    if (pipWindowRef.current) {
      try {
        pipWindowRef.current.close();
      } catch { }
      pipWindowRef.current = null;
    }
    setPipContainer(null);
  }, []);

  const openPipWindow = useCallback(async () => {
    if (!isJoined) return false;
    if (pipOpeningRef.current) return false;
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.focus();
      return true;
    }
    if (typeof window === 'undefined' || !('documentPictureInPicture' in window)) {
      return false;
    }

    pipOpeningRef.current = true;
    try {
      const pipWin = await window.documentPictureInPicture.requestWindow({
        width: 340,
        height: 270,
      });
      pipWindowRef.current = pipWin;

      const styleEl = pipWin.document.createElement('style');
      styleEl.textContent = `
        * { box-sizing: border-box; margin: 0; padding: 0; }
        html, body { width: 100%; height: 100%; background: #0a0c10; color: #f0f3f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; overflow: hidden; }
        .vc-pip-shell { display: flex; flex-direction: column; width: 100%; height: 100%; padding: 8px; gap: 8px; background: #0a0c10; }
        .vc-pip-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; font-weight: 700; color: #cbd5e1; }
        .vc-pip-title { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .vc-pip-dot { width: 8px; height: 8px; border-radius: 50%; background: #10b981; flex-shrink: 0; }
        .vc-pip-back-btn { display: inline-flex; align-items: center; gap: 4px; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.14); color: #f0f3f9; border-radius: 999px; padding: 3px 9px; font-size: 11px; font-weight: 600; cursor: pointer; flex-shrink: 0; }
        .vc-pip-back-btn:hover { background: rgba(255,255,255,0.16); }
        .vc-pip-stage { position: relative; flex: 1; min-height: 0; border-radius: 12px; overflow: hidden; background: radial-gradient(circle at 50% 40%, #171b26, #05070c); border: 1px solid #262b3d; }
        .vc-pip-stage.is-screen { background: #000; }
        .vc-pip-video { position: absolute; inset: 0; width: 100%; height: 100%; }
        .vc-pip-video video, .vc-pip-video div { width: 100% !important; height: 100% !important; object-fit: cover !important; }
        .vc-pip-stage.is-screen .vc-pip-video video, .vc-pip-stage.is-screen .vc-pip-video div { object-fit: contain !important; }
        .vc-pip-avatar-wrap { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
        .vc-pip-avatar { width: 56px; height: 56px; border-radius: 50%; background: linear-gradient(135deg, #6366f1, #c084fc); color: #fff; display: flex; align-items: center; justify-content: center; font-size: 22px; font-weight: 800; }
        .vc-pip-label { position: absolute; left: 0; right: 0; bottom: 0; display: flex; align-items: center; justify-content: space-between; padding: 18px 10px 6px; background: linear-gradient(0deg, rgba(0,0,0,0.75), transparent); font-size: 12px; font-weight: 600; }
        .vc-pip-count { font-size: 11px; color: #94a3b8; }
        .vc-pip-controls { display: flex; align-items: center; justify-content: center; gap: 10px; }
        .vc-pip-btn { width: 38px; height: 38px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.16); background: rgba(255,255,255,0.08); color: #f0f3f9; display: flex; align-items: center; justify-content: center; cursor: pointer; }
        .vc-pip-btn:hover:not(:disabled) { background: rgba(255,255,255,0.16); }
        .vc-pip-btn.off { background: rgba(239,68,68,0.22); border-color: rgba(239,68,68,0.65); color: #f87171; }
        .vc-pip-btn:disabled { opacity: 0.85; cursor: not-allowed; }
        .vc-pip-btn.leave { background: linear-gradient(135deg, #ef4444, #b91c1c); border-color: transparent; color: #fff; transform: rotate(135deg); }
      `;
      pipWin.document.head.appendChild(styleEl);

      const mountNode = pipWin.document.createElement('div');
      mountNode.style.width = '100%';
      mountNode.style.height = '100%';
      pipWin.document.body.appendChild(mountNode);

      pipWin.addEventListener('pagehide', () => {
        pipWindowRef.current = null;
        setPipContainer(null);
      });

      setPipContainer(mountNode);
      return true;
    } catch {
      return false;
    } finally {
      pipOpeningRef.current = false;
    }
  }, [isJoined]);

  const handleLeave = () => {
    closePipWindow();
    leaveCall();
    setSearchParams({});
    setIsMinimized(false);
    setDragPos(null);
    setShowMeetingSharePopup(false);
  };

  const copyInviteLink = () => {
    if (!channelName) return;
    const url = `${window.location.origin}/?room=${channelName}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleNativeShareInvite = async () => {
    if (!channelName) return;
    const url = `${window.location.origin}/?room=${channelName}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Join Meeting',
          text: `Join my meeting (${channelName})`,
          url,
        });
        return;
      } catch { }
    }
    copyInviteLink();
  };

  const inviteRoomCode = searchParams.get('room');
  const inviteTitle = searchParams.get('title');
  const inviteAt = searchParams.get('at');
  const totalParticipants = remoteParticipants.length + 1;

  // The host's own presence entry carries `startedAt` (see CallRoomManager) — everyone reads it
  // back off participantsMeta so the whole room's timer counts up from the same moment, host
  // included, rather than each person timing their own join.
  const hostMeta = participantsMeta.find((p) => p.isHost);
  const callStartedAt = hostMeta?.startedAt || null;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!isJoined) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isJoined]);
  const callDurationSec = callStartedAt ? Math.max(0, Math.floor((now - callStartedAt) / 1000)) : 0;

  // Show live call status in browser tab title and manage Google Meet-style Document PiP
  // when switching away from / back to the meeting tab.
  useEffect(() => {
    if (!inline || !isJoined || !channelName) return undefined;
    const prevTitle = document.title;
    document.title = `🔴 ${channelName} (${formatCallDuration(callDurationSec)}) — Meetings`;
    return () => {
      document.title = prevTitle;
    };
  }, [inline, isJoined, channelName, callDurationSec]);

  useEffect(() => {
    if (!inline || !isJoined) return undefined;
    const mediaSession = typeof navigator !== 'undefined' ? navigator.mediaSession : null;
    if (!mediaSession) return undefined;
    try {
      if ('MediaMetadata' in window) {
        mediaSession.metadata = new window.MediaMetadata({
          title: `Meeting #${channelName}`,
          artist: `${totalParticipants} in meeting`,
        });
      }
      mediaSession.playbackState = 'playing';
    } catch { }
    return undefined;
  }, [inline, isJoined, channelName, totalParticipants]);

  useEffect(() => {
    if (!inline || !isJoined) {
      closePipWindow();
      return undefined;
    }

    // Register Chrome 120+ Auto-PiP MediaSession action so switching tabs can automatically
    // pop out the Document Picture-in-Picture window without needing a manual click each time.
    const mediaSession = typeof navigator !== 'undefined' ? navigator.mediaSession : null;
    if (mediaSession) {
      try {
        mediaSession.setActionHandler('enterpictureinpicture', () => {
          openPipWindow();
        });
      } catch { }
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        openPipWindow();
      } else {
        closePipWindow();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (mediaSession) {
        try {
          mediaSession.setActionHandler('enterpictureinpicture', null);
        } catch { }
        try {
          mediaSession.playbackState = 'none';
        } catch { }
      }
    };
  }, [inline, isJoined, openPipWindow, closePipWindow]);

  // While someone is sharing their screen, give the share the full main area at its real aspect
  // ratio and move all other participants into a vertical right sidebar (horizontal bottom strip on
  // narrow mobile screens), the way Zoom/Meet present a screen share.
  const screenSharingRemotes = remoteParticipants.filter((p) => p.isScreenSharing);
  const screenSharingRemote =
    screenSharingRemotes.length > 1
      ? [...screenSharingRemotes].sort((a, b) => (b.screenShareStartedAt || 0) - (a.screenShareStartedAt || 0))[0]
      : screenSharingRemotes[0] || null;
  const isSpotlight = isScreenSharing || !!screenSharingRemote;
  const stripRemoteParticipants = remoteParticipants.filter(
    (user) => Number(user.uid) !== Number(screenSharingRemote?.uid)
  );
  const hasStripParticipants = !isScreenSharing || stripRemoteParticipants.length > 0;

  const openParticipantsPanel = () => {
    setSidePanelTab('participants');
    setShowParticipants(true);
  };

  // When user starts a call, minimizes, and navigates to another route (e.g. /python, /dashboard),
  // automatically switch to minimized mini-call widget mode instead of unmounting or dismissing.
  useEffect(() => {
    if (isJoined && !isMeetingRoute) {
      setIsMinimized(true);
    }
  }, [isJoined, isMeetingRoute]);

  if (inline) {
    if (!isJoined) {
      if (!isMeetingRoute) return null;
      return (
        <div className="vc-root vc-lobby">
          <div className="vc-lobby-card vc-lobby-split">
            {/* Live preview — exactly what everyone else will see the moment you join, the same
                way Meet's own "ready to join?" screen works, rather than a bare device-name list. */}
            <div className="vc-lobby-preview-col">
              <div className="vc-preview-stage">
                <LocalTile
                  className="vc-lobby-preview-tile"
                  registerLocalVideoEl={registerLocalVideoEl}
                  userName={userName || 'You'}
                  isHost={false}
                  isMicMuted={isMicMuted}
                  isCameraOff={isCameraOff}
                  isScreenSharing={false}
                  isSpeaking={false}
                />
                <div className="vc-lobby-preview-controls">
                  <button
                    type="button"
                    className={`vc-control-btn ${isMicMuted || !hasMic ? 'off' : ''}`}
                    onClick={toggleMic}
                    disabled={!hasMic}
                    title={!hasMic ? 'Microphone unavailable' : isMicMuted ? 'Unmute mic' : 'Mute mic'}
                  >
                    {isMicMuted || !hasMic ? <MicOffIcon size={18} /> : <MicIcon size={18} />}
                  </button>
                  <button
                    type="button"
                    className={`vc-control-btn ${isCameraOff || !hasCamera ? 'off' : ''}`}
                    onClick={toggleCamera}
                    disabled={!hasCamera}
                    title={!hasCamera ? 'Camera unavailable' : isCameraOff ? 'Turn camera on' : 'Turn camera off'}
                  >
                    {isCameraOff || !hasCamera ? <CameraOffIcon size={18} /> : <CameraIcon size={18} />}
                  </button>
                </div>
              </div>

              <VirtualBackgroundPicker
                virtualBackground={virtualBackground}
                onBgChange={handleBgChange}
                onCustomBgUpload={handleCustomBgUpload}
              />

              <DeviceSelectFields
                devices={devices}
                selectedCameraId={selectedCameraId}
                selectedMicId={selectedMicId}
                selectedSpeakerId={selectedSpeakerId}
                onCameraChange={switchCamera}
                onMicChange={switchMicrophone}
                onSpeakerChange={switchSpeaker}
                isLoadingDevices={isLoadingDevices}
                virtualBackground={virtualBackground}
                onBgChange={handleBgChange}
                onCustomBgUpload={handleCustomBgUpload}
              />
            </div>

            <div className="vc-lobby-options-col">
              <div className="vc-lobby-eyebrow">
                <SparklesIcon size={13} />
                <span>{inviteRoomCode ? 'Meeting Invite' : 'Instant Browser Meetings'}</span>
              </div>
              <h2>{inviteRoomCode ? 'Ready to join?' : 'Video calls made simple'}</h2>
              <p className="vc-lobby-intro">
                {inviteRoomCode
                  ? inviteTitle
                    ? `You're invited to "${inviteTitle}"${inviteAt ? ` · ${formatMeetingDateTime(inviteAt)}` : ''} (#${inviteRoomCode}).`
                    : `You're joining Meeting #${inviteRoomCode} from an invite link.`
                  : 'Start an instant room, schedule a meeting for later, or jump straight in with a code.'}
              </p>

              <div className="vc-form-group vc-name-field">
                <label>Your Display Name</label>
                <input
                  type="text"
                  className="vc-text-input"
                  placeholder="Enter your name"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                />
              </div>

              {joinError && <div className="vc-error-banner">{joinError}</div>}

              {!inviteRoomCode ? (
                <div className="vc-action-hub">
                  <div className="vc-primary-actions-row">
                    <button
                      type="button"
                      className="vc-btn-primary vc-btn-lg vc-btn-with-icon"
                      onClick={handleStartCall}
                      disabled={isJoining}
                    >
                      {isJoining ? 'Starting…' : <><ZapIcon size={16} /> Instant Meeting</>}
                    </button>
                    <button
                      type="button"
                      className="vc-btn-secondary vc-btn-lg vc-btn-with-icon"
                      onClick={openScheduleModal}
                      disabled={isJoining}
                    >
                      <CalendarIcon size={16} /> Schedule
                    </button>
                  </div>

                  <div className="vc-or-divider">
                    <span>or join with a code</span>
                  </div>

                  <form className="vc-join-inline-form" onSubmit={handleJoinCall}>
                    <input
                      type="text"
                      className="vc-text-input uppercase"
                      placeholder="Enter code (e.g. MEET-4820)"
                      value={roomCodeInput}
                      onChange={(e) => setRoomCodeInput(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="vc-btn-accent vc-btn-with-icon"
                      disabled={!roomCodeInput.trim() || isJoining}
                    >
                      <RocketIcon size={15} /> {isJoining ? 'Joining…' : 'Join'}
                    </button>
                  </form>
                </div>
              ) : (
                <div className="vc-invite-join-card">
                  <div className="vc-invite-code-row">
                    <span className="vc-invite-code-label">Room Code</span>
                    <span className="vc-scheduled-code">{inviteRoomCode}</span>
                  </div>
                  <form className="vc-join-inline-form" onSubmit={handleJoinCall}>
                    <input
                      type="text"
                      className="vc-text-input uppercase"
                      placeholder="e.g. MEET-4820"
                      value={roomCodeInput}
                      onChange={(e) => setRoomCodeInput(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="vc-btn-primary vc-btn-with-icon"
                      disabled={!roomCodeInput.trim() || isJoining}
                    >
                      <CameraIcon size={16} /> {isJoining ? 'Joining…' : 'Join Meeting'}
                    </button>
                  </form>
                </div>
              )}

              <div className="vc-lobby-perks">
                <span>HD Video &amp; Audio</span>
                <span>•</span>
                <span>Screen Sharing</span>
                <span>•</span>
                <span>In-Call Chat</span>
              </div>
            </div>

            {!inviteRoomCode && scheduledMeetings.length > 0 && (
              <div className="vc-scheduled-section">
                <div className="vc-scheduled-header">
                  <h4><CalendarIcon size={15} /> Scheduled Meetings ({scheduledMeetings.length})</h4>
                  <div className="vc-scheduled-header-actions">
                    {notificationPermission === 'default' && (
                      <button
                        type="button"
                        className="vc-reminder-perm-btn"
                        onClick={requestNotificationPermission}
                      >
                        <BellIcon size={13} /> Enable Alerts
                      </button>
                    )}
                    {notificationPermission === 'granted' && (
                      <>
                        <span className="vc-reminder-perm-badge granted">
                          <BellIcon size={12} /> Alerts On
                        </span>
                        <button
                          type="button"
                          className="vc-reminder-perm-btn"
                          onClick={handleTestNotification}
                          title="Send a test OS notification"
                        >
                          Test Alert
                        </button>
                      </>
                    )}
                    {notificationPermission === 'denied' && (
                      <span className="vc-reminder-perm-badge denied" title="Browser notifications are blocked; in-app reminders are still active">
                        <BellIcon size={12} /> In-App Alerts Only
                      </span>
                    )}
                    <button type="button" className="vc-btn-link" onClick={openScheduleModal}>
                      + Schedule another
                    </button>
                  </div>
                </div>
                <div className="vc-scheduled-list">
                  {scheduledMeetings.map((meeting) => {
                    const status = getMeetingTimingStatus(meeting.scheduledAt, meeting.durationMinutes);
                    const startDiffMs = new Date(meeting.scheduledAt).getTime() - lobbyNow;
                    return (
                      <div key={meeting.id} className={`vc-scheduled-item status-${status}`}>
                        <div className="vc-scheduled-info">
                          <div className="vc-scheduled-title-row">
                            <span className="vc-scheduled-title">{meeting.title}</span>
                            <span className={`vc-status-pill ${status}`}>
                              {status === 'live'
                                ? 'Live now'
                                : status === 'soon' && startDiffMs > 0
                                  ? `Starts in ${formatCountdown(startDiffMs)}`
                                  : status === 'past'
                                    ? 'Past'
                                    : 'Upcoming'}
                            </span>
                          </div>
                          <div className="vc-scheduled-meta">
                            <span><ClockIcon size={12} /> {formatMeetingDateTime(meeting.scheduledAt)} ({meeting.durationMinutes} min)</span>
                            <span className="vc-scheduled-code">{meeting.code}</span>
                          </div>
                        </div>
                        <div className="vc-scheduled-actions">
                          <button
                            type="button"
                            className="vc-btn-primary vc-btn-sm"
                            onClick={() => handleJoinScheduledMeeting(meeting.code)}
                            disabled={isJoining}
                          >
                            Join
                          </button>
                          <button
                            type="button"
                            className="vc-btn-icon-sm"
                            onClick={() => openEditScheduleModal(meeting)}
                            title="Edit scheduled meeting"
                          >
                            <EditIcon size={14} />
                          </button>
                          <button
                            type="button"
                            className="vc-btn-icon-sm"
                            onClick={() => handleCopyScheduledLink(meeting)}
                            title={copiedScheduleId === meeting.id ? 'Copied!' : 'Copy invite link'}
                          >
                            {copiedScheduleId === meeting.id ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                          </button>
                          <button
                            type="button"
                            className="vc-btn-icon-sm"
                            onClick={() => downloadMeetingIcs(meeting)}
                            title="Download calendar invite (.ics)"
                          >
                            <DownloadIcon size={14} />
                          </button>
                          <button
                            type="button"
                            className="vc-btn-icon-sm danger"
                            onClick={() => handleDeleteScheduledMeeting(meeting.id)}
                            title="Delete scheduled meeting"
                          >
                            <TrashIcon size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {activeReminder && (() => {
            const remainingMs = new Date(activeReminder.meeting.scheduledAt).getTime() - lobbyNow;
            return (
              <div className="vc-reminder-toast" role="alert">
                <div className="vc-reminder-toast-icon">
                  <BellIcon size={18} />
                </div>
                <div className="vc-reminder-toast-body">
                  <div className="vc-reminder-toast-badge">
                    {remainingMs <= 0
                      ? 'Meeting Starting Now'
                      : `Starting in ${formatCountdown(remainingMs)}`}
                  </div>
                  <div className="vc-reminder-toast-title">{activeReminder.meeting.title}</div>
                  <div className="vc-reminder-toast-meta">
                    {formatMeetingDateTime(activeReminder.meeting.scheduledAt)} · {activeReminder.meeting.code}
                  </div>
                </div>
                <div className="vc-reminder-toast-actions">
                  <button
                    type="button"
                    className="vc-btn-primary vc-btn-sm"
                    onClick={() => {
                      const code = activeReminder.meeting.code;
                      setActiveReminder(null);
                      handleJoinScheduledMeeting(code);
                    }}
                  >
                    Join
                  </button>
                  <button
                    type="button"
                    className="vc-modal-close"
                    onClick={() => setActiveReminder(null)}
                    title="Dismiss"
                  >
                    <XIcon size={14} />
                  </button>
                </div>
              </div>
            );
          })()}

          {showScheduleModal && (
            <div className="vc-modal-backdrop" onClick={closeScheduleModal}>
              <div className="vc-modal-card vc-schedule-modal" onClick={(e) => e.stopPropagation()}>
                <div className="vc-modal-header">
                  <h3>
                    <CalendarIcon size={16} />{' '}
                    {createdMeeting
                      ? editingMeetingId === null
                        ? 'Meeting Scheduled'
                        : 'Meeting Updated'
                      : editingMeetingId
                        ? 'Edit Scheduled Meeting'
                        : 'Schedule a Meeting'}
                  </h3>
                  <button type="button" className="vc-modal-close" onClick={closeScheduleModal}>
                    <XIcon size={14} />
                  </button>
                </div>

                {!createdMeeting ? (
                  <form className="vc-modal-body" onSubmit={handleCreateScheduledMeeting}>
                    <div className="vc-form-group">
                      <label>Meeting Title</label>
                      <input
                        type="text"
                        className="vc-text-input"
                        placeholder="e.g. Sprint Planning"
                        value={scheduleForm.title}
                        onChange={(e) => setScheduleForm((f) => ({ ...f, title: e.target.value }))}
                        autoFocus
                      />
                    </div>

                    <div className="vc-schedule-row">
                      <div className="vc-form-group">
                        <label>Date</label>
                        <input
                          type="date"
                          className="vc-text-input"
                          value={scheduleForm.date}
                          onChange={(e) => setScheduleForm((f) => ({ ...f, date: e.target.value }))}
                          required
                        />
                      </div>
                      <div className="vc-form-group">
                        <label>Time</label>
                        <input
                          type="time"
                          className="vc-text-input"
                          value={scheduleForm.time}
                          onChange={(e) => setScheduleForm((f) => ({ ...f, time: e.target.value }))}
                          required
                        />
                      </div>
                    </div>

                    <div className="vc-form-group">
                      <label>Duration</label>
                      <select
                        className="vc-text-input"
                        value={scheduleForm.durationMinutes}
                        onChange={(e) => setScheduleForm((f) => ({ ...f, durationMinutes: Number(e.target.value) }))}
                      >
                        <option value={15}>15 minutes</option>
                        <option value={30}>30 minutes</option>
                        <option value={45}>45 minutes</option>
                        <option value={60}>1 hour</option>
                        <option value={90}>1 hour 30 minutes</option>
                        <option value={120}>2 hours</option>
                      </select>
                    </div>

                    <div className="vc-form-group">
                      <label>Notes / Agenda (Optional)</label>
                      <textarea
                        className="vc-text-input vc-textarea"
                        rows={3}
                        placeholder="Add meeting agenda or notes..."
                        value={scheduleForm.notes}
                        onChange={(e) => setScheduleForm((f) => ({ ...f, notes: e.target.value }))}
                      />
                    </div>

                    <div className="vc-modal-actions-inline">
                      <button type="button" className="vc-btn-secondary" onClick={closeScheduleModal}>
                        Cancel
                      </button>
                      <button type="submit" className="vc-btn-primary vc-btn-with-icon">
                        <CalendarIcon size={15} /> {editingMeetingId ? 'Save Changes' : 'Create Scheduled Meeting'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="vc-modal-body">
                    <div className="vc-schedule-confirm">
                      <div className="vc-schedule-confirm-title">{createdMeeting.title}</div>
                      <div className="vc-scheduled-meta">
                        <span><ClockIcon size={13} /> {formatMeetingDateTime(createdMeeting.scheduledAt)} ({createdMeeting.durationMinutes} min)</span>
                        <span className="vc-scheduled-code">{createdMeeting.code}</span>
                      </div>
                      <div className="vc-invite-link-box">
                        <input
                          type="text"
                          className="vc-text-input"
                          readOnly
                          value={buildMeetingInviteUrl(createdMeeting)}
                        />
                        <button
                          type="button"
                          className="vc-btn-accent vc-btn-sm vc-btn-with-icon"
                          onClick={() => handleCopyScheduledLink(createdMeeting)}
                        >
                          {copiedScheduleId === createdMeeting.id ? <><CheckIcon size={14} /> Copied</> : <><CopyIcon size={14} /> Copy</>}
                        </button>
                      </div>
                    </div>

                    <div className="vc-schedule-share-grid">
                      <button
                        type="button"
                        className="vc-btn-secondary vc-btn-with-icon"
                        onClick={() => handleCopyInviteDetails(createdMeeting)}
                      >
                        {copiedInviteSummary ? <><CheckIcon size={14} /> Invite Copied</> : <><CopyIcon size={14} /> Copy Full Invite</>}
                      </button>
                      <button
                        type="button"
                        className="vc-btn-secondary vc-btn-with-icon"
                        onClick={() => downloadMeetingIcs(createdMeeting)}
                      >
                        <DownloadIcon size={14} /> Download .ics
                      </button>
                      <a
                        className="vc-btn-secondary vc-btn-with-icon vc-link-btn"
                        href={buildGoogleCalendarUrl(createdMeeting)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <CalendarIcon size={14} /> Google Calendar
                      </a>
                    </div>

                    <div className="vc-modal-actions-inline">
                      <button type="button" className="vc-btn-secondary" onClick={closeScheduleModal}>
                        Done
                      </button>
                      <button
                        type="button"
                        className="vc-btn-primary vc-btn-with-icon"
                        onClick={() => handleJoinScheduledMeeting(createdMeeting.code)}
                      >
                        <CameraIcon size={15} /> Start Now
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      );
    }
  } else {
    // Global <VideoCall /> (in App.js) only renders mini call when joined and (minimized or away from meeting page)
    if (!isJoined) return null;
    if (isMeetingRoute && !isMinimized) return null;
  }

  const handleExpandCall = () => {
    setIsMinimized(false);
    if (!isMeetingRoute) {
      navigate(`/${channelName ? `?room=${channelName}` : ''}`);
    }
  };

  if (isMinimized || (!isMeetingRoute && isJoined)) {
    return (
      <div
        ref={miniCallRef}
        className="vc-mini-call"
        style={dragPos ? { left: dragPos.x, top: dragPos.y, right: 'auto', bottom: 'auto' } : undefined}
      >
        <div className="vc-mini-call-dragbar" onMouseDown={handleDragStart} onTouchStart={handleDragStart}>
          <span className="vc-mini-call-title">
            Meeting #{channelName} · {totalParticipants}
          </span>
          <button type="button" className="vc-mini-call-expand" onClick={handleExpandCall} title="Expand">
            <ExpandIcon size={13} />
          </button>
        </div>
        <div className="vc-mini-call-video">
          {isScreenSharing ? (
            <LocalTile
              registerLocalVideoEl={registerLocalVideoEl}
              playLocalVideoIn={playLocalVideoIn}
              pipOpen={Boolean(pipContainer)}
              userName={userName}
              isHost={isHost}
              isMicMuted={isMicMuted}
              isCameraOff={isCameraOff}
              isScreenSharing={isScreenSharing}
              isSpeaking={false}
              onClick={handleExpandCall}
            />
          ) : screenSharingRemote ? (
            <RemoteTile user={screenSharingRemote} isSpeaking={false} onClick={handleExpandCall} />
          ) : (
            <LocalTile
              registerLocalVideoEl={registerLocalVideoEl}
              playLocalVideoIn={playLocalVideoIn}
              pipOpen={Boolean(pipContainer)}
              userName={userName}
              isHost={isHost}
              isMicMuted={isMicMuted}
              isCameraOff={isCameraOff}
              isScreenSharing={isScreenSharing}
              isSpeaking={false}
              onClick={handleExpandCall}
            />
          )}
        </div>
        <div className="vc-mini-call-controls">
          <button
            type="button"
            className={`vc-control-btn small ${isMicMuted || !hasMic ? 'off' : ''}`}
            onClick={toggleMic}
            disabled={!hasMic}
            title={!hasMic ? 'Microphone unavailable' : isMicMuted ? 'Unmute mic' : 'Mute mic'}
          >
            {isMicMuted || !hasMic ? <MicOffIcon size={14} /> : <MicIcon size={14} />}
          </button>
          <button type="button" className="vc-control-btn small vc-leave-btn" onClick={handleLeave} title="Leave meeting">
            <PhoneIcon size={14} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="vc-root vc-in-call">
      <div className="vc-call-main">
        <div className="vc-teams-topbar">
          <div className="vc-call-room-info">
            <span className="vc-live-indicator" title="In meeting" />
            <span className="vc-room-code-tag">#{channelName}</span>
            {callStartedAt && <span className="vc-call-timer">{formatCallDuration(callDurationSec)}</span>}
          </div>

          <div className="vc-teams-actions">
            {typeof window !== 'undefined' && 'documentPictureInPicture' in window && (
              <button
                type="button"
                className={`vc-tb-btn ${pipContainer ? 'active' : ''}`}
                onClick={() => (pipContainer ? closePipWindow() : openPipWindow())}
                title={pipContainer ? 'Close floating PiP window' : 'Pop out floating call window'}
              >
                <PictureInPictureIcon size={16} />
                <span>Pop out</span>
              </button>
            )}
            <button
              type="button"
              className={`vc-tb-btn ${showParticipants && sidePanelTab === 'chat' ? 'active' : ''}`}
              onClick={() => openSidePanel('chat')}
              title="Chat"
            >
              <span className="vc-tb-icon-wrap">
                💬
                {unreadChatCount > 0 && <span className="vc-tb-badge">{unreadChatCount}</span>}
              </span>
              <span>Chat</span>
            </button>
            <button
              type="button"
              className={`vc-tb-btn ${showParticipants && sidePanelTab === 'participants' ? 'active' : ''}`}
              onClick={() => openSidePanel('participants')}
              title="People"
            >
              <span className="vc-tb-icon-wrap">
                <UsersIcon size={16} />
                <span className="vc-tb-count">{totalParticipants}</span>
              </span>
              <span>People</span>
            </button>
            <button
              type="button"
              className={`vc-tb-btn ${isHandRaised ? 'active-warm' : ''}`}
              onClick={toggleHandRaise}
              title={isHandRaised ? 'Lower hand' : 'Raise hand'}
            >
              <HandIcon size={16} />
              <span>{isHandRaised ? 'Lower' : 'Raise'}</span>
            </button>
            <div className="vc-tb-react-wrap">
              <button
                type="button"
                className={`vc-tb-btn ${showReactionsMenu ? 'active' : ''}`}
                onClick={() => setShowReactionsMenu((v) => !v)}
                title="Reactions"
              >
                <SmileIcon size={16} />
                <span>React</span>
              </button>
              {showReactionsMenu && (
                <div className="vc-reactions-popover">
                  {['👍', '❤️', '😂', '👏', '🎉', '🔥'].map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      className="vc-reaction-choice"
                      onClick={() => {
                        sendReaction(emoji);
                        setShowReactionsMenu(false);
                      }}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button type="button" className="vc-tb-btn" onClick={() => setShowSettings(true)} title="Audio & video settings">
              <SettingsIcon size={16} />
              <span>Settings</span>
            </button>
            <button type="button" className="vc-tb-btn" onClick={copyInviteLink} title="Copy invite link">
              {copiedLink ? <CheckIcon size={16} /> : <LinkIcon size={16} />}
              <span>{copiedLink ? 'Copied' : 'Invite'}</span>
            </button>
            <button type="button" className="vc-tb-btn" onClick={() => setIsMinimized(true)} title="Minimize">
              <MinimizeIcon size={16} />
              <span>Mini</span>
            </button>

            <span className="vc-topbar-divider" />

            <button
              type="button"
              className={`vc-tb-btn vc-tb-media ${isCameraOff || !hasCamera ? 'off' : ''}`}
              onClick={toggleCamera}
              disabled={!hasCamera}
              title={!hasCamera ? 'Camera unavailable' : isCameraOff ? 'Turn camera on' : 'Turn camera off'}
            >
              {isCameraOff || !hasCamera ? <CameraOffIcon size={16} /> : <CameraIcon size={16} />}
              <span>Camera</span>
            </button>
            <button
              type="button"
              className={`vc-tb-btn vc-tb-media ${isMicMuted || !hasMic ? 'off' : ''}`}
              onClick={toggleMic}
              disabled={!hasMic}
              title={!hasMic ? 'Microphone unavailable' : isMicMuted ? 'Unmute mic' : 'Mute mic'}
            >
              {isMicMuted || !hasMic ? <MicOffIcon size={16} /> : <MicIcon size={16} />}
              <span>Mic</span>
            </button>
            <button
              type="button"
              className={`vc-tb-btn vc-tb-media ${isSpeakerMuted ? 'off' : ''}`}
              onClick={toggleSpeaker}
              title={isSpeakerMuted ? 'Turn speaker on' : 'Turn speaker off'}
            >
              {isSpeakerMuted ? <SpeakerOffIcon size={16} /> : <SpeakerIcon size={16} />}
              <span>Speaker</span>
            </button>
            <button
              type="button"
              className={`vc-tb-btn vc-tb-media ${isScreenSharing ? 'stop-share' : ''}`}
              onClick={toggleScreenShare}
              title={isScreenSharing ? 'Stop sharing' : 'Share screen'}
            >
              {isScreenSharing ? <XIcon size={16} /> : <ScreenShareIcon size={16} />}
              <span>{isScreenSharing ? 'Stop' : 'Share'}</span>
            </button>
            <button type="button" className="vc-tb-leave-btn" onClick={handleLeave} title="Leave meeting">
              <PhoneIcon size={15} />
              <span>Leave</span>
            </button>
          </div>
        </div>

        {reactions.length > 0 && (
          <div className="vc-reactions-overlay" aria-live="polite">
            {reactions.map((r) => (
              <div key={r.id} className="vc-floating-reaction">
                <span className="vc-floating-emoji">{r.emoji}</span>
                <span className="vc-floating-sender">{r.senderName}</span>
              </div>
            ))}
          </div>
        )}

        {audioBlocked && (
          <button type="button" className="vc-audio-unlock-banner" onClick={enableAudioPlayback}>
            🔊 Tap to enable sound
          </button>
        )}

        {isSpotlight ? (
          <div className="vc-video-grid vc-grid-spotlight">
            <div className="vc-spotlight-main">
              {isScreenSharing ? (
                <LocalTile
                  className="vc-spotlight-screen"
                  registerLocalVideoEl={registerLocalVideoEl}
                  playLocalVideoIn={playLocalVideoIn}
                  pipOpen={Boolean(pipContainer)}
                  userName={userName}
                  isHost={isHost}
                  isMicMuted={isMicMuted}
                  isCameraOff={isCameraOff}
                  isScreenSharing={isScreenSharing}
                  isSpeaking={speakingUid === Number(localUid) && !isMicMuted}
                  onClick={openParticipantsPanel}
                />
              ) : (
                <RemoteTile
                  user={screenSharingRemote}
                  pipOpen={Boolean(pipContainer)}
                  isSpeaking={speakingUid === Number(screenSharingRemote.uid) && screenSharingRemote.hasAudio}
                  onClick={openParticipantsPanel}
                />
              )}
            </div>
            {hasStripParticipants && (
              <div className="vc-spotlight-strip">
                {!isScreenSharing && (
                  <LocalTile
                    small
                    registerLocalVideoEl={registerLocalVideoEl}
                    playLocalVideoIn={playLocalVideoIn}
                    pipOpen={Boolean(pipContainer)}
                    userName={userName}
                    isHost={isHost}
                    isMicMuted={isMicMuted}
                    isCameraOff={isCameraOff}
                    isScreenSharing={isScreenSharing}
                    isHandRaised={isHandRaised}
                    isSpeaking={speakingUid === Number(localUid) && !isMicMuted}
                    onClick={openParticipantsPanel}
                  />
                )}
                {stripRemoteParticipants.map((user) => (
                  <RemoteTile
                    key={user.uid}
                    user={user}
                    small
                    pipOpen={Boolean(pipContainer)}
                    isSpeaking={speakingUid === Number(user.uid) && user.hasAudio}
                    onClick={openParticipantsPanel}
                  />
                ))}
              </div>
            )}
          </div>
        ) : (
          <div
            className={`vc-video-grid ${totalParticipants === 1
              ? 'vc-grid-solo'
              : totalParticipants === 2
                ? 'vc-grid-duo'
                : totalParticipants === 3
                  ? 'vc-grid-trio'
                  : totalParticipants === 4
                    ? 'vc-grid-quad'
                    : 'vc-grid-many'
              }`}
          >
            <LocalTile
              registerLocalVideoEl={registerLocalVideoEl}
              playLocalVideoIn={playLocalVideoIn}
              pipOpen={Boolean(pipContainer)}
              userName={userName}
              isHost={isHost}
              isMicMuted={isMicMuted}
              isCameraOff={isCameraOff}
              isScreenSharing={isScreenSharing}
              isHandRaised={isHandRaised}
              isSpeaking={speakingUid === Number(localUid) && !isMicMuted}
              onClick={openParticipantsPanel}
            />

            {remoteParticipants.map((user) => (
              <RemoteTile
                key={user.uid}
                user={user}
                pipOpen={Boolean(pipContainer)}
                isSpeaking={speakingUid === Number(user.uid) && user.hasAudio}
                onClick={openParticipantsPanel}
              />
            ))}
          </div>
        )}

        <div className="vc-controls-bar">
          <button
            type="button"
            className={`vc-control-btn ${isMicMuted || !hasMic ? 'off' : ''}`}
            onClick={toggleMic}
            disabled={!hasMic}
            title={!hasMic ? 'Microphone unavailable' : isMicMuted ? 'Unmute mic' : 'Mute mic'}
          >
            {isMicMuted || !hasMic ? <MicOffIcon /> : <MicIcon />}
          </button>
          <button
            type="button"
            className={`vc-control-btn ${isCameraOff || !hasCamera ? 'off' : ''}`}
            onClick={toggleCamera}
            disabled={!hasCamera}
            title={!hasCamera ? 'Camera unavailable' : isCameraOff ? 'Turn camera on' : 'Turn camera off'}
          >
            {isCameraOff || !hasCamera ? <CameraOffIcon /> : <CameraIcon />}
          </button>
          <button
            type="button"
            className={`vc-control-btn ${isSpeakerMuted ? 'off' : ''}`}
            onClick={toggleSpeaker}
            title={isSpeakerMuted ? 'Turn speaker on' : 'Turn speaker off'}
          >
            {isSpeakerMuted ? <SpeakerOffIcon /> : <SpeakerIcon />}
          </button>
          <button
            type="button"
            className={`vc-control-btn ${isScreenSharing ? 'active vc-stop-share-btn' : ''}`}
            onClick={toggleScreenShare}
            title={isScreenSharing ? 'Stop sharing' : 'Share screen'}
          >
            {isScreenSharing ? <XIcon size={20} /> : <ScreenShareIcon />}
          </button>
          <button type="button" className="vc-control-btn vc-leave-btn" onClick={handleLeave} title="Leave meeting">
            <PhoneIcon />
          </button>
        </div>

        {isHost && showMeetingSharePopup && channelName && (
          <div className="vc-meeting-share-popup" role="dialog" aria-label="Share meeting link">
            <div className="vc-meeting-share-header">
              <h4>Your meeting&apos;s ready</h4>
              <button
                type="button"
                className="vc-modal-close"
                onClick={() => setShowMeetingSharePopup(false)}
                title="Close"
              >
                <XIcon size={14} />
              </button>
            </div>
            <p className="vc-meeting-share-desc">
              Share this meeting link with others you want in the meeting
            </p>
            <div className="vc-invite-link-box">
              <input
                type="text"
                className="vc-text-input"
                readOnly
                value={`${window.location.origin}/?room=${channelName}`}
              />
              <button
                type="button"
                className="vc-btn-accent vc-btn-sm vc-btn-with-icon"
                onClick={copyInviteLink}
              >
                {copiedLink ? <><CheckIcon size={14} /> Copied</> : <><CopyIcon size={14} /> Copy</>}
              </button>
            </div>
            <div className="vc-meeting-share-footer">
              <span className="vc-scheduled-code">Code: {channelName}</span>
              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  className="vc-btn-secondary vc-btn-sm vc-btn-with-icon"
                  onClick={handleNativeShareInvite}
                >
                  <LinkIcon size={13} /> Share
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Side panel pushes the call's own width to make room rather than floating over it (on
          desktop) — always mounted, width-collapsed when closed, so it can transition smoothly. */}
      <div className={`vc-side-panel ${showParticipants ? 'open' : ''}`}>
        <div className="vc-side-panel-inner">
          <div className="vc-side-panel-header">
            <div className="vc-side-panel-tabs">
              <button
                type="button"
                className={`vc-panel-tab-btn ${sidePanelTab === 'participants' ? 'active' : ''}`}
                onClick={() => setSidePanelTab('participants')}
              >
                <UsersIcon size={14} /> {participantsMeta.length || totalParticipants}
              </button>
              <button
                type="button"
                className={`vc-panel-tab-btn ${sidePanelTab === 'chat' ? 'active' : ''}`}
                onClick={() => setSidePanelTab('chat')}
              >
                💬 Chat
              </button>
            </div>
            <button type="button" className="vc-modal-close" onClick={() => setShowParticipants(false)}>
              <XIcon size={14} />
            </button>
          </div>
          {sidePanelTab === 'participants' ? (
            <div className="vc-side-panel-body">
              {hostMeta && (
                <div className="vc-host-banner">
                  👑 Host: <strong>{hostMeta.name}</strong>
                  {Number(hostMeta.uid) === Number(localUid) ? ' (You)' : ''}
                </div>
              )}
              {participantsMeta.length > 0 ? (
                participantsMeta.map((p) => (
                  <div key={p.uid} className="vc-participant-row">
                    <span className="vc-avatar-circle small">{(p.name || '?').charAt(0).toUpperCase()}</span>
                    <span className="vc-participant-name">
                      {p.name}
                      {Number(p.uid) === Number(localUid) ? ' (You)' : ''}
                    </span>
                    {p.isHost && <span className="vc-host-tag">HOST</span>}
                  </div>
                ))
              ) : (
                <p className="vc-modal-empty">Just you for now — share the invite link!</p>
              )}
            </div>
          ) : (
            <div className="vc-side-panel-body vc-panel-body-chat">
              <div className="vc-chat-messages" ref={chatScrollRef}>
                {chatMessages.length > 0 ? (
                  chatMessages.map((msg) => (
                    <div key={msg.id} className={`vc-chat-item ${Number(msg.senderId) === Number(localUid) ? 'my-msg' : ''}`}>
                      <div className="vc-chat-bubble">
                        <div className="vc-chat-meta">
                          <span className="vc-chat-sender">
                            {msg.senderName}
                            {msg.isHost ? ' 👑' : ''}
                          </span>
                          <span className="vc-chat-time">{msg.time}</span>
                        </div>
                        <div className="vc-chat-text">{msg.text}</div>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="vc-modal-empty">No messages yet — say hi!</p>
                )}
              </div>
              <form className="vc-chat-form" onSubmit={handleSendChatForm}>
                <input
                  type="text"
                  className="vc-text-input"
                  placeholder="Type a message..."
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                />
                <button type="submit" className="vc-btn-accent" disabled={!chatInput.trim()}>
                  Send
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
      {/* Full-screen tap-to-close catcher, mobile only (see CSS) — on desktop the panel just
          pushes the layout and doesn't need dismissing by an outside click. */}
      {showParticipants && <div className="vc-side-panel-scrim" onClick={() => setShowParticipants(false)} />}

      {showSettings && (
        <div className="vc-modal-backdrop" onClick={() => setShowSettings(false)}>
          <div className="vc-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="vc-modal-header">
              <h3>
                <SettingsIcon size={16} /> Audio &amp; Video Settings
              </h3>
              <button type="button" className="vc-modal-close" onClick={() => setShowSettings(false)}>
                <XIcon size={14} />
              </button>
            </div>
            <div className="vc-modal-body">
              <DeviceSelectFields
                devices={devices}
                selectedCameraId={selectedCameraId}
                selectedMicId={selectedMicId}
                selectedSpeakerId={selectedSpeakerId}
                onCameraChange={switchCamera}
                onMicChange={switchMicrophone}
                onSpeakerChange={switchSpeaker}
                isLoadingDevices={isLoadingDevices}
              />
              <VirtualBackgroundPicker
                virtualBackground={virtualBackground}
                onBgChange={handleBgChange}
                onCustomBgUpload={handleCustomBgUpload}
              />
              {devices.speakers.length === 0 && (
                <p className="vc-modal-empty">
                  Speaker switching isn't supported in this browser — it'll use your system's
                  default output.
                </p>
              )}
            </div>
            <div className="vc-modal-actions">
              <button type="button" className="vc-btn-primary full-width" onClick={() => setShowSettings(false)}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {pipContainer &&
        createPortal(
          <PipCallView
            channelName={channelName}
            totalParticipants={totalParticipants}
            callDurationText={formatCallDuration(callDurationSec)}
            remoteParticipants={remoteParticipants}
            screenSharingRemote={screenSharingRemote}
            speakingUid={speakingUid}
            userName={userName}
            isMicMuted={isMicMuted}
            isCameraOff={isCameraOff}
            isScreenSharing={isScreenSharing}
            hasMic={hasMic}
            hasCamera={hasCamera}
            toggleMic={toggleMic}
            toggleCamera={toggleCamera}
            playLocalVideoIn={playLocalVideoIn}
            onBackToTab={() => {
              closePipWindow();
              window.focus();
            }}
            onLeave={handleLeave}
          />,
          pipContainer
        )}
    </div>
  );
}

export default VideoCall;
