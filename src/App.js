import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Link, Navigate, useLocation } from 'react-router-dom';
import { VideoCallProvider } from './videocall/VideoCallContext';
import VideoCallPage from './pages/VideoCallPage';
import ThemeSwitcher from './components/ThemeSwitcher';
import logo from './assets/logo.svg';
import './App.css';

// Preserve ?room=CODE when old /meeting or /video-call invite links are opened on the standalone app.
function RedirectPreservingSearch({ to }) {
  const location = useLocation();
  return <Navigate to={`${to}${location.search}`} replace />;
}

const VALID_THEMES = ['dark', 'dracula', 'light', 'sepia'];
const THEME_COLOR = {
  dark: '#0a0c10',
  dracula: '#0d0b14',
  light: '#f8fafc',
  sepia: '#f4ecd8',
};

function App() {
  const [theme, setTheme] = useState(() => {
    const stored = localStorage.getItem('app-theme');
    return VALID_THEMES.includes(stored) ? stored : 'dark';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('app-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLOR[theme]);
  }, [theme]);

  return (
    <BrowserRouter>
      <VideoCallProvider>
        <div className="meetings-app">
          <header className="meetings-header">
            <Link to="/" className="meetings-brand" title="Toolstack Meetings">
              <img src={logo} alt="Toolstack Meetings logo" className="meetings-logo" />
              <span className="meetings-brand-title">Toolstack</span>
              <span className="meetings-brand-badge">Meetings</span>
            </Link>

            <div className="meetings-header-right">
              <ThemeSwitcher theme={theme} onChange={setTheme} />
            </div>
          </header>

          <main className="meetings-main">
            <Routes>
              <Route path="/" element={<VideoCallPage />} />
              <Route path="/meeting" element={<RedirectPreservingSearch to="/" />} />
              <Route path="/video-call" element={<RedirectPreservingSearch to="/" />} />
              <Route path="*" element={<RedirectPreservingSearch to="/" />} />
            </Routes>
          </main>
        </div>
      </VideoCallProvider>
    </BrowserRouter>
  );
}

export default App;
