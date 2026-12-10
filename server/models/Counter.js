const mongoose = require('mongoose');

/**
 * Atomic sequence counter collection for concurrency-safe human-readable IDs (e.g. UR-1001).
 */
const counterSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true
    },
    seq: {
      type: Number,
      required: true,
      default: 1000
    }
  },
  { versionKey: false }
);

const Counter = mongoose.model('Counter', counterSchema);

module.exports = Counter;
