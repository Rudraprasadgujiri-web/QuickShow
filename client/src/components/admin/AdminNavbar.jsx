
import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useClerk, useUser } from "@clerk/clerk-react";
import {
  ChevronDown,
  CircleUserRound,
  LogOut,
  Settings,
  Home,
  Camera,
} from "lucide-react";

import { assets } from "../../assets/assets";

const AdminNavbar = () => {
  const navigate = useNavigate();

  const { user, isLoaded } = useUser();
  const { signOut } = useClerk();

  const [menuOpen, setMenuOpen] = useState(false);
  const [imageError, setImageError] = useState(false);

  const menuRef = useRef(null);

  // ==========================================
  // ADMIN PROFILE INFORMATION
  // ==========================================

  const adminName =
    user?.fullName ||
    user?.firstName ||
    "Administrator";

  const adminEmail =
    user?.primaryEmailAddress?.emailAddress ||
    "";

  // Clerk automatically provides the current
  // profile image, including a Google image
  // when available.
  const profileImage = user?.imageUrl || "";

  // ==========================================
  // RESET IMAGE ERROR WHEN PHOTO CHANGES
  // ==========================================

  useEffect(() => {
    setImageError(false);
  }, [profileImage]);

  // ==========================================
  // CLOSE DROPDOWN ON OUTSIDE CLICK / ESCAPE
  // ==========================================

  useEffect(() => {
    if (!menuOpen) return;

    const handleOutsideClick = (event) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target)
      ) {
        setMenuOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    document.addEventListener(
      "mousedown",
      handleOutsideClick
    );

    document.addEventListener(
      "keydown",
      handleEscape
    );

    return () => {
      document.removeEventListener(
        "mousedown",
        handleOutsideClick
      );

      document.removeEventListener(
        "keydown",
        handleEscape
      );
    };
  }, [menuOpen]);

  // ==========================================
  // NAVIGATION
  // ==========================================

  const handleNavigate = (path) => {
    setMenuOpen(false);
    navigate(path);
  };

  // ==========================================
  // LOGOUT
  // ==========================================

  const handleLogout = async () => {
    try {
      setMenuOpen(false);
      await signOut();
      navigate("/");
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  // ==========================================
  // PROFILE AVATAR
  // ==========================================

  const ProfileAvatar = ({ size = "small" }) => {
    const sizeClass =
      size === "large"
        ? "h-12 w-12"
        : "h-9 w-9";

    return (
      <div
        className={`
          ${sizeClass}
          flex shrink-0 items-center justify-center
          overflow-hidden rounded-full
          border border-white/20
          bg-[#292929]
        `}
      >
        {profileImage && !imageError ? (
          <img
            src={profileImage}
            alt="Admin profile"
            className="h-full w-full object-cover"
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
          />
        ) : (
          <CircleUserRound
            className="h-6 w-6 text-gray-400"
          />
        )}
      </div>
    );
  };

  // ==========================================
  // MAIN NAVBAR
  // ==========================================

  return (
    <header
      className="
        relative z-50
        flex h-16 items-center justify-between
        border-b border-gray-300/20
        bg-[#111111]
        px-4 sm:px-6 md:px-10
        text-white
      "
    >
      {/* QUICK SHOW LOGO */}
      <Link
        to="/"
        onClick={() => setMenuOpen(false)}
        className="shrink-0"
      >
        <img
          src={assets.logo}
          alt="Quick Show"
          className="h-auto w-28 sm:w-32 md:w-36"
        />
      </Link>

      {/* ADMIN ACCOUNT */}
      {isLoaded && user && (
        <div
          ref={menuRef}
          className="relative"
        >
          <button
            type="button"
            onClick={() =>
              setMenuOpen((previous) => !previous)
            }
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-label="Admin account menu"
            className="
              flex items-center gap-2
              rounded-full
              border border-white/10
              bg-white/5
              py-1.5 pl-1.5 pr-3
              transition
              hover:bg-white/10
            "
          >
            <ProfileAvatar />

            <div className="hidden text-left sm:block">
              <p className="max-w-32 truncate text-sm font-medium">
                {adminName}
              </p>
              <p className="text-xs text-gray-400">
                Administrator
              </p>
            </div>

            <ChevronDown
              size={16}
              className={`text-gray-400 transition-transform ${
                menuOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {/* PROFILE DROPDOWN */}
          {menuOpen && (
            <div
              role="menu"
              className="
                absolute right-0 top-full mt-3
                w-72 max-w-[calc(100vw-2rem)]
                overflow-hidden rounded-xl
                border border-white/15
                bg-[#1b1b1b]
                shadow-2xl
              "
            >
              {/* ADMIN DETAILS */}
              <div className="flex items-center gap-3 border-b border-white/10 px-4 py-4">
                <ProfileAvatar size="large" />

                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {adminName}
                  </p>

                  <p className="truncate text-xs text-gray-400">
                    {adminEmail}
                  </p>
                </div>
              </div>

              {/* MANAGE PROFILE PHOTO */}
              <button
                type="button"
                role="menuitem"
                onClick={() =>
                  handleNavigate("/admin/profile")
                }
                className="
                  flex w-full items-center gap-3
                  px-4 py-3 text-left text-sm
                  transition hover:bg-white/10
                "
              >
                <Camera
                  size={17}
                  className="text-primary"
                />
                Manage Profile Photo
              </button>

              {/* PROFILE SETTINGS */}
              <button
                type="button"
                role="menuitem"
                onClick={() =>
                  handleNavigate("/admin/profile")
                }
                className="
                  flex w-full items-center gap-3
                  px-4 py-3 text-left text-sm
                  transition hover:bg-white/10
                "
              >
                <Settings size={17} />
                Profile Settings
              </button>

              {/* BACK TO WEBSITE */}
              <button
                type="button"
                role="menuitem"
                onClick={() => handleNavigate("/")}
                className="
                  flex w-full items-center gap-3
                  px-4 py-3 text-left text-sm
                  transition hover:bg-white/10
                "
              >
                <Home size={17} />
                Back to Website
              </button>

              {/* LOGOUT */}
              <div className="border-t border-white/10">
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="
                    flex w-full items-center gap-3
                    px-4 py-3 text-left text-sm
                    text-red-400 transition
                    hover:bg-red-500/10
                  "
                >
                  <LogOut size={17} />
                  Logout
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </header>
  );
};

export default AdminNavbar;
