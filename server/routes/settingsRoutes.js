import { Router } from 'express';
import { getSettings, updateSettings } from '../controllers/settingsController.js';
import { validateBody } from '../middleware/validateRequest.js';
import { updateSettingsSchema } from '../utils/validators.js';

const router = Router();

router.get('/', getSettings);
router.put('/', validateBody(updateSettingsSchema), updateSettings);

export default router;
