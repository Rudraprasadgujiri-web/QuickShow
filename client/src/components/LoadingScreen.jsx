
import React from "react";
import "./LoadingScreen.css";

const LoadingScreen = ({
  message = "Preparing your cinematic experience...",
  exiting = false,
}) => {
  return (
    <div
      className={`quickshow-loading ${
        exiting ? "quickshow-loading-exit" : ""
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="quickshow-loading-content">
        <div className="quickshow-loading-brand">
          <span className="quickshow-loading-q">
            Q
            <span className="quickshow-loading-play" />
          </span>
          <span className="quickshow-loading-quick">
            uick
          </span>
          <span className="quickshow-loading-show">
            Show
          </span>
        </div>

        <div className="quickshow-loading-bar">
          <div className="quickshow-loading-progress" />
        </div>

        <p className="quickshow-loading-message">
          {message}
        </p>
      </div>
    </div>
  );
};

export default LoadingScreen;
