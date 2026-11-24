const mongoose = require('mongoose');

const eventRegistrationSchema = new mongoose.Schema(
  {
    event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
    resident: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    registeredAt: { type: Date, default: Date.now },

    // Panel revision: joining gives the resident an attendance QR code; this random code is what it carries.
    attendanceCode: { type: String, unique: true, sparse: true },

    attendance: {
      isPresent: { type: Boolean, default: false },
      checkedInAt: { type: Date },
      checkedInBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // official who scanned QR
    },
  },
  { timestamps: true }
);

eventRegistrationSchema.index({ event: 1, resident: 1 }, { unique: true });

module.exports = mongoose.model('EventRegistration', eventRegistrationSchema);
