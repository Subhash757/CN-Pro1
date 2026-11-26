import { Router } from 'express';
import {
  clearTransfers,
  deleteTransferRecord,
  listTransfers,
  recordTransferMetadata,
} from '../controllers/transferController.js';
import { validateBody } from '../middleware/validateRequest.js';
import { transferMetadataSchema } from '../utils/validators.js';

const router = Router();

router.get('/', listTransfers);
router.post('/', validateBody(transferMetadataSchema), recordTransferMetadata);
router.delete('/', clearTransfers);
router.delete('/:id', deleteTransferRecord);

export default router;
