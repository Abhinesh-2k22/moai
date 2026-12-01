const mongoose = require('mongoose');

const GroupSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    members: [{
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User'
        },
        guestName: {
            type: String
        },
        dummyUserId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'DummyUser'
        },
        addedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User'
        },
        joinedAt: {
            type: Date,
            default: Date.now
        },
        isVaultMember: {
            type: Boolean,
            default: false
        },
        openingVaultBalance: {
            type: Number,
            default: 0
        }
    }],
    status: {
        type: String,
        enum: ['open', 'closed'],
        default: 'open'
    },
    vaultId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Vault',
        default: null
    },
    isVaultTrip: {
        type: Boolean,
        default: false
    },
    tripAdminId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    supportAdminId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    tripClosedSummary: {
        closedAt: { type: Date },
        totalSpent: { type: Number, default: 0 },
        totalTreasuryUsed: { type: Number, default: 0 },
        totalPersonalSpent: { type: Number, default: 0 },
        perMemberVaultUsed: [{
            memberKey: { type: String },
            userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
            guestName: { type: String },
            vaultUsed: { type: Number, default: 0 }
        }]
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model('Group', GroupSchema);
