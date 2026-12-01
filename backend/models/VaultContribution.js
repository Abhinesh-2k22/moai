const mongoose = require('mongoose');

const VaultContributionSchema = new mongoose.Schema({
    vaultId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Vault',
        required: true,
        index: true
    },
    memberUserId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    memberDummyId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'DummyUser'
    },
    memberGuestName: {
        type: String
    },
    type: {
        type: String,
        enum: ['contribution', 'refund', 'adjustment'],
        default: 'contribution'
    },
    amount: {
        type: Number,
        required: true,
        min: 0.01
    },
    forMonth: {
        type: String, // "YYYY-MM" e.g. "2026-12"
        required: true
    },
    paidDate: {
        type: Date,
        default: Date.now
    },
    recordedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    updatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    },
    lastUpdatedAt: {
        type: Date
    },
    paymentMethodName: {
        type: String,
        default: 'Unspecified'
    },
    note: {
        type: String,
        default: ''
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
}, { timestamps: true });

VaultContributionSchema.index({ vaultId: 1, forMonth: 1 });
VaultContributionSchema.index({ vaultId: 1, memberUserId: 1 });

module.exports = mongoose.model('VaultContribution', VaultContributionSchema);

