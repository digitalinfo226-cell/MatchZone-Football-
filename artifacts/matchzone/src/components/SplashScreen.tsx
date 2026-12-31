import React, { useEffect, useState } from 'react';

export function SplashScreen() {
  const [visible, setVisible] = useState(true);
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    // Show splash screen for 2.2 - 2.4 seconds then trigger smooth fade-out
    const fadeTimer = setTimeout(() => {
      setFadingOut(true);
    }, 2300);

    // Completely unmount after fade-out transition finishes (600ms)
    const removeTimer = setTimeout(() => {
      setVisible(false);
    }, 2950);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(removeTimer);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      id="matchzone-splash"
      className={`mz-splash-screen ${fadingOut ? 'mz-splash-fade-out' : ''}`}
      aria-hidden="true"
    >
      {/* Background Ambient Stadium Glow */}
      <div className="mz-splash-ambient-bg" />

      {/* Center Content Wrapper */}
      <div className="mz-splash-content">
        {/* Ripple / Pulse Expanding Waves Container */}
        <div className="mz-splash-logo-container">
          {/* 3 Concentric Ripple/Pulse Waves */}
          <div className="mz-splash-ripple mz-splash-ripple-1" />
          <div className="mz-splash-ripple mz-splash-ripple-2" />
          <div className="mz-splash-ripple mz-splash-ripple-3" />

          {/* Central Logo Box */}
          <div className="mz-splash-logo-box" style={{ overflow: 'hidden', padding: 0, borderRadius: '50%' }}>
            <img
              src="/app-logo-192.png"
              alt="MatchZone"
              style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }}
            />
          </div>
        </div>

        {/* Brand App Name */}
        <div className="mz-splash-brand">
          <h1 className="mz-splash-title">
            Match<span className="mz-splash-title-highlight">Zone</span>
          </h1>
        </div>

        {/* Arabic Slogan */}
        <p className="mz-splash-slogan">عالم كرة القدم بين يديك</p>

        {/* Sleek Neon Loading Progress Bar */}
        <div className="mz-splash-progress-track">
          <div className="mz-splash-progress-bar" />
        </div>
      </div>
    </div>
  );
}
export default SplashScreen;
