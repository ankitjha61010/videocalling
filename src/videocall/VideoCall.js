import React, { useEffect, useRef, useState } from 'react';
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
} from './icons';
import './VideoCall.css';

function formatCallDuration(totalSeconds) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function RemoteTile({ user, isSpeaking, onClick, small }) {
  const videoRef = useRef(null);

  useEffect(() => {
    if (videoRef.current && user.videoTrack) {
      try {
        user.videoTrack.play(videoRef.current);
      } catch { }
    }
  }, [user.videoTrack]);

  return (
    <div className={`vc-tile ${isSpeaking ? 'vc-tile-speaking' : ''} ${small ? 'vc-tile-small' : ''}`} onClick={onClick}>
      <div className="vc-tile-video" ref={videoRef} />
      {!user.hasVideo && (
        <div className="vc-tile-avatar-fallback">
          <span className="vc-avatar-circle">{(user.name || '?').charAt(0).toUpperCase()}</span>
        </div>
      )}
      {user.isHost && <span className="vc-tile-host-badge">HOST</span>}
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
  userName,
  isHost,
  isMicMuted,
  isCameraOff,
  isScreenSharing,
  isSpeaking,
  onClick,
  small,
}) {
  return (
    <div
      className={`vc-tile vc-tile-local ${className} ${isSpeaking ? 'vc-tile-speaking' : ''} ${small ? 'vc-tile-small' : ''}`}
      onClick={onClick}
    >
      <div className="vc-tile-video" ref={registerLocalVideoEl} />
      {isCameraOff && !isScreenSharing && (
        <div className="vc-tile-avatar-fallback">
          <span className="vc-avatar-circle">{(userName || '?').charAt(0).toUpperCase()}</span>
        </div>
      )}
      {isHost && <span className="vc-tile-host-badge">HOST</span>}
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
    isScreenSharing,
    remoteParticipants,
    participantsMeta,
    speakingUid,
    registerLocalVideoEl,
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
    setSearchParams({ room: code });
  };

  const handleJoinCall = (e) => {
    e.preventDefault();
    if (!roomCodeInput.trim()) return;
    joinCall(roomCodeInput);
    setSearchParams({ room: roomCodeInput.trim().toUpperCase() });
  };

  const handleLeave = () => {
    leaveCall();
    setSearchParams({});
    setIsMinimized(false);
    setDragPos(null);
  };

  const copyInviteLink = () => {
    if (!channelName) return;
    const url = `${window.location.origin}/?room=${channelName}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const inviteRoomCode = searchParams.get('room');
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

  // While someone is sharing their screen, give the share the full main area at its real aspect
  // ratio and move all other participants into a vertical left sidebar (horizontal bottom strip on
  // narrow mobile screens), the way Zoom/Meet present a screen share.
  const screenSharingRemote = remoteParticipants.find((p) => p.isScreenSharing);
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
                  className={`vc-control-btn ${isMicMuted ? 'off' : ''}`}
                  onClick={toggleMic}
                  title={isMicMuted ? 'Unmute mic' : 'Mute mic'}
                >
                  {isMicMuted ? <MicOffIcon /> : <MicIcon />}
                </button>
                <button
                  type="button"
                  className={`vc-control-btn ${isCameraOff ? 'off' : ''}`}
                  onClick={toggleCamera}
                  title={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
                >
                  {isCameraOff ? <CameraOffIcon /> : <CameraIcon />}
                </button>
              </div>

              {deviceError && <div className="vc-error-banner">{deviceError}</div>}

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
              <h2>Start a Meeting</h2>
              <p className="vc-lobby-intro">
                {inviteRoomCode
                  ? `You're joining Meeting #${inviteRoomCode} from an invite link.`
                  : "Start a new meeting and share the link, or join one you've been invited to."}
              </p>

              <div className="vc-form-group">
                <label>Your Name</label>
                <input
                  type="text"
                  className="vc-text-input"
                  placeholder="Enter your name"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                />
              </div>

              <VirtualBackgroundPicker
                virtualBackground={virtualBackground}
                onBgChange={handleBgChange}
                onCustomBgUpload={handleCustomBgUpload}
              />

              {joinError && <div className="vc-error-banner">{joinError}</div>}

              <div className={`vc-lobby-choices ${inviteRoomCode ? 'single-choice' : ''}`}>
                {!inviteRoomCode && (
                  <div className="vc-choice-card">
                    <h4 className="vc-card-title-icon"><SparklesIcon size={16} /> Start a New Meeting</h4>
                    <p>You'll get a shareable link — anyone who opens it can join instantly.</p>
                    <button
                      type="button"
                      className="vc-btn-primary full-width vc-btn-with-icon"
                      onClick={handleStartCall}
                      disabled={isJoining}
                    >
                      {isJoining ? 'Starting…' : <><CameraIcon size={16} /> Start Meeting</>}
                    </button>
                  </div>
                )}

                <div className="vc-choice-card">
                  <h4 className="vc-card-title-icon"><RocketIcon size={16} /> Join a Meeting</h4>
                  <p>Enter the meeting code shared with you (e.g. MEET-4820):</p>
                  <form className="vc-join-input-row" onSubmit={handleJoinCall}>
                    <input
                      type="text"
                      className="vc-text-input uppercase"
                      placeholder="e.g. MEET-4820"
                      value={roomCodeInput}
                      onChange={(e) => setRoomCodeInput(e.target.value)}
                    />
                    <button type="submit" className="vc-btn-accent" disabled={!roomCodeInput.trim() || isJoining}>
                      {isJoining ? 'Joining…' : 'Join Meeting'}
                    </button>
                  </form>
                </div>
              </div>
            </div>
          </div>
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
            className={`vc-control-btn small ${isMicMuted ? 'off' : ''}`}
            onClick={toggleMic}
            title={isMicMuted ? 'Unmute mic' : 'Mute mic'}
          >
            {isMicMuted ? <MicOffIcon size={14} /> : <MicIcon size={14} />}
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
        <div className="vc-call-header">
          <div className="vc-call-room-info">
            <span className="vc-room-code-tag">Meeting #{channelName}</span>
            {callStartedAt && <span className="vc-call-timer">⏱ {formatCallDuration(callDurationSec)}</span>}
            <span className="vc-participant-count">● {totalParticipants} in meeting</span>
          </div>
          <div className="vc-call-header-actions">
            <button type="button" className="vc-btn-icon" onClick={copyInviteLink} title="Copy invite link">
              {copiedLink ? <CheckIcon size={15} /> : <LinkIcon size={15} />}
            </button>
            <button
              type="button"
              className={`vc-btn-icon ${showParticipants && sidePanelTab === 'participants' ? 'active' : ''}`}
              onClick={() => openSidePanel('participants')}
              title="Participants"
            >
              <UsersIcon size={15} /> {totalParticipants}
            </button>
            <button
              type="button"
              className={`vc-btn-icon ${showParticipants && sidePanelTab === 'chat' ? 'active' : ''}`}
              onClick={() => openSidePanel('chat')}
              title="Chat"
            >
              💬{unreadChatCount > 0 && <span className="vc-chat-badge">{unreadChatCount}</span>}
            </button>
            <button type="button" className="vc-btn-icon" onClick={() => setShowSettings(true)} title="Change Virtual Background">
              <ImageIcon size={15} />
            </button>
            <button type="button" className="vc-btn-icon" onClick={() => setShowSettings(true)} title="Audio & video settings">
              <SettingsIcon size={15} />
            </button>
            <button type="button" className="vc-btn-icon" onClick={() => setIsMinimized(true)} title="Minimize">
              <MinimizeIcon size={15} />
            </button>
          </div>
        </div>

        {audioBlocked && (
          <button type="button" className="vc-audio-unlock-banner" onClick={enableAudioPlayback}>
            🔊 Tap to enable sound
          </button>
        )}

        {isSpotlight ? (
          <div className="vc-video-grid vc-grid-spotlight">
            {hasStripParticipants && (
              <div className="vc-spotlight-strip">
                {!isScreenSharing && (
                  <LocalTile
                    small
                    registerLocalVideoEl={registerLocalVideoEl}
                    userName={userName}
                    isHost={isHost}
                    isMicMuted={isMicMuted}
                    isCameraOff={isCameraOff}
                    isScreenSharing={isScreenSharing}
                    isSpeaking={speakingUid === Number(localUid) && !isMicMuted}
                    onClick={openParticipantsPanel}
                  />
                )}
                {stripRemoteParticipants.map((user) => (
                  <RemoteTile
                    key={user.uid}
                    user={user}
                    small
                    isSpeaking={speakingUid === Number(user.uid) && user.hasAudio}
                    onClick={openParticipantsPanel}
                  />
                ))}
              </div>
            )}
            <div className="vc-spotlight-main">
              {isScreenSharing ? (
                <LocalTile
                  className="vc-spotlight-screen"
                  registerLocalVideoEl={registerLocalVideoEl}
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
                  isSpeaking={speakingUid === Number(screenSharingRemote.uid) && screenSharingRemote.hasAudio}
                  onClick={openParticipantsPanel}
                />
              )}
            </div>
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
              userName={userName}
              isHost={isHost}
              isMicMuted={isMicMuted}
              isCameraOff={isCameraOff}
              isScreenSharing={isScreenSharing}
              isSpeaking={speakingUid === Number(localUid) && !isMicMuted}
              onClick={openParticipantsPanel}
            />

            {remoteParticipants.map((user) => (
              <RemoteTile
                key={user.uid}
                user={user}
                isSpeaking={speakingUid === Number(user.uid) && user.hasAudio}
                onClick={openParticipantsPanel}
              />
            ))}
          </div>
        )}

        <div className="vc-controls-bar">
          <button
            type="button"
            className={`vc-control-btn ${isMicMuted ? 'off' : ''}`}
            onClick={toggleMic}
            title={isMicMuted ? 'Unmute mic' : 'Mute mic'}
          >
            {isMicMuted ? <MicOffIcon /> : <MicIcon />}
          </button>
          <button
            type="button"
            className={`vc-control-btn ${isCameraOff ? 'off' : ''}`}
            onClick={toggleCamera}
            title={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
          >
            {isCameraOff ? <CameraOffIcon /> : <CameraIcon />}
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
            className={`vc-control-btn ${isScreenSharing ? 'active' : ''}`}
            onClick={toggleScreenShare}
            title={isScreenSharing ? 'Stop sharing' : 'Share screen'}
          >
            <ScreenShareIcon />
          </button>
          <button type="button" className="vc-control-btn vc-leave-btn" onClick={handleLeave} title="Leave meeting">
            <PhoneIcon />
          </button>
        </div>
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
              {deviceError && <div className="vc-error-banner">{deviceError}</div>}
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
    </div>
  );
}

export default VideoCall;
