// server/models/ScheduledMessage.js
import { Schema, model } from "mongoose";

const scheduledMessageSchema = new Schema(
  {
    user:           { type: Schema.Types.ObjectId, ref: "User", required: true },
    conversationId: { type: Schema.Types.ObjectId, ref: "Conversation", required: true },
    message:        { type: Schema.Types.Mixed, required: true },  // what send_message would receive
    sendAt:         { type: Date, required: true }
  },
  { timestamps: true }
);

scheduledMessageSchema.index({ sendAt: 1 });
scheduledMessageSchema.index({ user: 1, conversationId: 1 });

export default model("ScheduledMessage", scheduledMessageSchema);
