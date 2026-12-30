// server/models/Status.js
import { Schema, model } from "mongoose";

const statusSchema = new Schema(
  {
    user:      { type: Schema.Types.ObjectId, ref: "User", required: true },
    type:      { type: String, enum: ["text", "image", "video", "voice"], required: true },
    text:      { type: String, maxlength: 700, default: "" },
    mediaUrl:  { type: String },
    style:     { type: String, maxlength: 40 },
    // friends: everyone I'm friends with · except / only: friends minus / just the people listed
    audience:  { type: String, enum: ["friends", "except", "only"], default: "friends" },
    people:    [{ type: Schema.Types.ObjectId, ref: "User" }],
    // A group status is shown to the members of one group instead
    group:     { type: Schema.Types.ObjectId, ref: "Conversation" },
    viewers: [
      {
        _id:   false,
        user:  { type: Schema.Types.ObjectId, ref: "User" },
        at:    { type: Date, default: Date.now },
        emoji: { type: String }
      }
    ],
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true }
);

statusSchema.index({ user: 1, expiresAt: 1 });
statusSchema.index({ group: 1, expiresAt: 1 });

export default model("Status", statusSchema);
