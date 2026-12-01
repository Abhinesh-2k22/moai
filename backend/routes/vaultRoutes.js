const express = require('express');
const router = express.Router();
const vaultController = require('../controllers/vaultController');
const auth = require('../middleware/auth');

router.post('/', auth, vaultController.createVault);
router.get('/', auth, vaultController.getVaults);
router.get('/custody/summary', auth, vaultController.getCustodySummary);
router.get('/:id', auth, vaultController.getVault);
router.patch('/:id', auth, vaultController.updateVault);
router.post('/:id/members', auth, vaultController.addMember);
router.patch('/:id/admin', auth, vaultController.transferAdmin);
router.patch('/:id/support-admin', auth, vaultController.updateSupportAdmin);

router.post('/:id/contributions', auth, vaultController.addContribution);
router.get('/:id/contributions', auth, vaultController.getContributions);
router.put('/:id/contributions/:cid', auth, vaultController.updateContribution);
router.delete('/:id/contributions/:cid', auth, vaultController.deleteContribution);

router.post('/:id/trips/start', auth, vaultController.startTrip);
router.post('/:id/trips/:groupId/end', auth, vaultController.endTrip);

module.exports = router;

