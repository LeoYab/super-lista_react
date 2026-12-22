import React from 'react';

// Shown while the session or a lazy route is loading (styles in App.css).
const SplashScreen = () => (
  <div className="loading-auth" role="status" aria-label="Cargando">
    <img src="/logo.svg" alt="" className="loading-auth-icon" />
    <span className="loading-auth-title">Super Lista</span>
    <div className="loading-auth-spinner"></div>
  </div>
);

export default SplashScreen;
