import React from 'react';
import VideoCall from '../videocall/VideoCall';

// Scoped directly to the standalone app root — camera/mic are released when the tab closes.
function VideoCallPage() {
  return (
    <div className="meetings-page-wrapper">
      <section className="meetings-stage">
        <VideoCall inline />
      </section>
    </div>
  );
}

export default VideoCallPage;
