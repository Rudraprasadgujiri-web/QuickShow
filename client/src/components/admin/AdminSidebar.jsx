
import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useUser } from "@clerk/clerk-react";

import {
  LayoutDashboardIcon,
  ListCollapseIcon,
  ListIcon,
  PlusSquareIcon,
  FilmIcon,
  ScanLineIcon,
  UserRoundIcon,
  CameraIcon,
} from "lucide-react";

const AdminSidebar = () => {
  const { user, isLoaded } = useUser();
  const navigate = useNavigate();

  const [failedImageUrl, setFailedImageUrl] = useState("");

  // ==========================================
  // ADMIN DETAILS FROM CLERK
  // ==========================================

  const adminName =
    user?.fullName?.trim() ||
    [user?.firstName, user?.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    user?.username ||
    "Administrator";

  const adminPhoto = user?.imageUrl || "";

  const showPhoto =
    isLoaded &&
    Boolean(adminPhoto) &&
    failedImageUrl !== adminPhoto;

  // ==========================================
  // ADMIN NAVIGATION LINKS
  // ==========================================

  const adminNavlinks = [
    {
      name: "Dashboard",
      path: "/admin",
      icon: LayoutDashboardIcon,
    },
    {
      name: "Add Shows",
      path: "/admin/add-shows",
      icon: PlusSquareIcon,
    },
    {
      name: "List Shows",
      path: "/admin/list-shows",
      icon: ListIcon,
    },
    {
      name: "List Bookings",
      path: "/admin/list-bookings",
      icon: ListCollapseIcon,
    },
    {
      name: "Manage Movies",
      path: "/admin/manage-movies",
      icon: FilmIcon,
    },
    {
      name: "Scan Tickets",
      path: "/admin/scan-tickets",
      icon: ScanLineIcon,
    },
    {
      name: "My Profile",
      path: "/admin/profile",
      icon: CameraIcon,
    },
  ];

  const handleProfileClick = () => {
    navigate("/admin/profile");
  };

  return (
    <aside
      className="
        flex
        h-[calc(100vh-64px)]
        w-full
        max-w-13
        shrink-0
        flex-col
        items-center
        overflow-y-auto
        border-r
        border-gray-300/20
        bg-[#111111]
        pt-8
        text-sm
        text-white
        md:max-w-60
      "
    >
      {/* ADMIN PROFILE PHOTO */}

      <button
        type="button"
        onClick={handleProfileClick}
        title="Manage Admin Profile"
        aria-label="Manage Admin Profile"
        className="
          group
          relative
          flex
          h-10 w-10
          shrink-0
          items-center
          justify-center
          overflow-hidden
          rounded-full
          border-2
          border-primary/50
          bg-[#292929]
          transition-all
          duration-200
          hover:border-primary
          md:h-16
          md:w-16
        "
      >
        {showPhoto ? (
          <img
            key={adminPhoto}
            src={adminPhoto}
            alt={`${adminName}'s profile photo`}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
            onError={() => setFailedImageUrl(adminPhoto)}
          />
        ) : (
          <UserRoundIcon
            className="
              h-6 w-6
              text-gray-400
              md:h-9 md:w-9
            "
          />
        )}

        {/* PHOTO EDIT ICON */}

        <span
          className="
            absolute
            inset-0
            hidden
            items-center
            justify-center
            bg-black/60
            opacity-0
            transition-opacity
            group-hover:opacity-100
            md:flex
          "
        >
          <CameraIcon className="h-5 w-5 text-white" />
        </span>
      </button>

      {/* ADMIN NAME ONLY */}

      <p
        className="
          mt-3
          hidden
          max-w-[180px]
          truncate
          text-center
          text-sm
          font-semibold
          md:block
        "
        title={adminName}
      >
        {adminName}
      </p>

      {/* ADMIN NAVIGATION */}

      <nav className="mt-6 w-full">
        {adminNavlinks.map((link) => {
          const Icon = link.icon;

          return (
            <NavLink
              key={link.path}
              to={link.path}
              end={link.path === "/admin"}
              title={link.name}
              className={({ isActive }) =>
                `
                  relative
                  flex
                  w-full
                  items-center
                  gap-2
                  py-2.5
                  text-gray-400
                  transition-colors
                  duration-200
                  hover:bg-primary/10
                  hover:text-white
                  max-md:justify-center
                  md:pl-8
                  ${
                    isActive
                      ? "bg-primary/15 text-primary"
                      : ""
                  }
                `
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className="h-5 w-5 shrink-0" />

                  <p className="max-md:hidden">
                    {link.name}
                  </p>

                  <span
                    className={`
                      absolute
                      right-0
                      h-10
                      w-1.5
                      rounded-l
                      ${
                        isActive
                          ? "bg-primary"
                          : ""
                      }
                    `}
                  />
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </aside>
  );
};

export default AdminSidebar;
