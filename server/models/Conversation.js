// server/models/Conversation.js
import { Schema, model } from "mongoose";

// Chats that are not one-to-one keep a row per member. Old documents have no `kind`;
// they are all one-to-one, which is what DIRECT matches.
export const DIRECT = { $in: [null, "direct"] };

const memberSchema = new Schema(
  {
    user:        { type: Schema.Types.ObjectId, ref: "User", required: true },
    role:        { type: String, enum: ["owner", "admin", "member"], default: "member" },
    joinedAt:    { type: Date, default: Date.now },
    deliveredAt: { type: Date, default: Date.now },
    readAt:      { type: Date, default: Date.now },   // drives the unread count
    seenAt:      { type: Date, default: Date.now }    // what others may see (read receipts on)
  },
  { _id: false }
);

const conversationSchema = new Schema(
  {
    kind:           { type: String, enum: ["direct", "self", "group", "community", "channel"], default: "direct" },
    name:           { type: String, trim: true, maxlength: 100 },
    description:    { type: String, trim: true, maxlength: 1000 },
    photo:          { type: String },
    members:        { type: [memberSchema], default: undefined },
    settings: {
      send:     { type: String, enum: ["everyone", "admins"] },   // who can post
      edit:     { type: String, enum: ["everyone", "admins"] },   // who can change name/photo/description
      add:      { type: String, enum: ["everyone", "admins"] },   // who can add people
      approve:  { type: Boolean },                                // admins approve invite-link joins
      history:  { type: Boolean }                                 // new members see earlier messages
    },
    inviteCode:     { type: String, unique: true, sparse: true },
    joinRequests:   { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: undefined },
    community:      { type: Schema.Types.ObjectId, ref: "Conversation" },  // the community a group belongs to
    disappearSecs:  { type: Number },
    participants:   [{ type: Schema.Types.ObjectId, ref: "User", required: true }],
    lastMessage:    { type: Schema.Types.ObjectId, ref: "Message", default: null },
    lastMessageAt:  { type: Date, default: Date.now }
  },
  { timestamps: true }
);

// Speed up "find conversation between two specific users"
conversationSchema.index({ participants: 1 });

export default model("Conversation", conversationSchema);
