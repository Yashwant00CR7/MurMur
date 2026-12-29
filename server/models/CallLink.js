// server/models/CallLink.js
import { Schema, model } from "mongoose";

const callLinkSchema = new Schema(
  {
    code:  { type: String, required: true, unique: true },
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type:  { type: String, enum: ["voice", "video"], default: "video" }
  },
  { timestamps: true }
);

export default model("CallLink", callLinkSchema);
