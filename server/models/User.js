
import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true, // Clerk user ID
    },

    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },

    // Google/Clerk profile photo
    image: {
      type: String,
      default: "",
    },

    // Custom uploaded profile photo
    profilePhoto: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

// Select the photo to display
userSchema.virtual("displayPhoto").get(function () {
  return (
    this.profilePhoto ||
    this.image ||
    ""
  );
});

// Include virtual properties in JSON responses
userSchema.set("toJSON", { virtuals: true });
userSchema.set("toObject", { virtuals: true });

const User =
  mongoose.models.User ||
  mongoose.model("User", userSchema);

export default User;
