
import React, { useEffect, useState } from "react";
import { useAuth, useUser } from "@clerk/clerk-react";
import { Camera, Trash2, UserRound } from "lucide-react";
import toast from "react-hot-toast";

const Profile = () => {
  const { user, isLoaded } = useUser();
  const { getToken } = useAuth();

  const [profile, setProfile] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [saving, setSaving] = useState(false);

  const baseUrl = (
    import.meta.env.VITE_BASE_URL || ""
  ).replace(/\/$/, "");

  useEffect(() => {
    if (!isLoaded || !user) return;

    let active = true;

    const loadProfile = async () => {
      try {
        const token = await getToken();

        const response = await fetch(
          `${baseUrl}/api/user/profile`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (!response.ok) {
          throw new Error("Unable to load profile.");
        }

        const data = await response.json();

        if (active) {
          setProfile(data.profile);
        }
      } catch (error) {
        console.error(error);
      }
    };

    void loadProfile();

    return () => {
      active = false;
    };
  }, [isLoaded, user?.id, getToken, baseUrl]);

  useEffect(() => {
    if (!selectedFile) {
      setPreview("");
      return;
    }

    const url = URL.createObjectURL(selectedFile);
    setPreview(url);

    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];

    if (!file) return;

    if (
      !["image/jpeg", "image/png", "image/webp"].includes(
        file.type
      )
    ) {
      toast.error("Choose a JPG, PNG or WebP image.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be smaller than 5 MB.");
      return;
    }

    setSelectedFile(file);
  };

  const handleUpload = async () => {
    if (!user || !selectedFile || saving) return;

    setSaving(true);

    try {
      await user.setProfileImage({
        file: selectedFile,
      });

      await user.reload();

      const token = await getToken();

      const response = await fetch(
        `${baseUrl}/api/user/profile/photo`,
        {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Photo synchronization failed."
        );
      }

      setProfile(data.profile);
      setSelectedFile(null);

      toast.success("Profile photo updated!");
    } catch (error) {
      console.error(error);
      toast.error(
        error.message || "Unable to upload photo."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!user || saving) return;

    setSaving(true);

    try {
      await user.setProfileImage({
        file: null,
      });

      await user.reload();

      const token = await getToken();

      const response = await fetch(
        `${baseUrl}/api/user/profile/photo`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Unable to remove photo."
        );
      }

      setProfile(data.profile);
      setSelectedFile(null);

      toast.success("Custom photo removed.");
    } catch (error) {
      console.error(error);
      toast.error(
        error.message || "Unable to remove photo."
      );
    } finally {
      setSaving(false);
    }
  };

  const displayPhoto =
    preview ||
    profile?.displayPhoto ||
    user?.imageUrl ||
    "";

  if (!isLoaded) {
    return (
      <div className="min-h-screen bg-[#090909] text-white flex items-center justify-center">
        Loading profile...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#090909] px-4 py-28 text-white">
      <div className="mx-auto max-w-lg rounded-2xl border border-white/10 bg-[#171717] p-6 shadow-xl">
        <h1 className="mb-2 text-2xl font-semibold">
          My Profile
        </h1>

        <p className="mb-8 text-sm text-gray-400">
          Manage your Quick Show profile photo.
        </p>

        <div className="flex flex-col items-center gap-4">
          <div className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-full border-4 border-primary bg-[#292929]">
            {displayPhoto ? (
              <img
                src={displayPhoto}
                alt="Profile"
                className="h-full w-full object-cover"
              />
            ) : (
              <UserRound className="h-14 w-14 text-gray-400" />
            )}
          </div>

          <div className="text-center">
            <h2 className="text-lg font-medium">
              {profile?.name || user?.fullName || "User"}
            </h2>

            <p className="text-sm text-gray-400">
              {profile?.email ||
                user?.primaryEmailAddress?.emailAddress}
            </p>
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-medium hover:bg-primary-dull">
            <Camera size={18} />
            Choose Photo
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handleFileChange}
              disabled={saving}
            />
          </label>

          {selectedFile && (
            <button
              type="button"
              onClick={handleUpload}
              disabled={saving}
              className="w-full rounded-lg bg-green-600 px-5 py-3 font-medium hover:bg-green-700 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Profile Photo"}
            </button>
          )}

          <button
            type="button"
            onClick={handleRemove}
            disabled={saving || !profile?.hasCustomPhoto}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-500/40 px-5 py-3 text-red-400 hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 size={17} />
            Remove Custom Photo
          </button>

          <p className="text-center text-xs text-gray-400">
            If no custom photo is uploaded, your Google
            or Clerk profile picture will be used when
            available.
          </p>
        </div>
      </div>
    </div>
  );
};

export default Profile;
