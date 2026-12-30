// server/models/Report.js
import { Schema, model } from "mongoose";

const reportSchema = new Schema(
  {
    reporter:       { type: Schema.Types.ObjectId, ref: "User", required: true },
    user:           { type: Schema.Types.ObjectId, ref: "User" },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation" },
    reason:         { type: String, maxlength: 500, default: "" },
    // The last few messages at the time, so the report can be judged later
    messages:       [{ _id: false, sender: Schema.Types.ObjectId, content: String, messageType: String, mediaUrl: String, createdAt: Date }]
  },
  { timestamps: true }
);

export default model("Report", reportSchema);
