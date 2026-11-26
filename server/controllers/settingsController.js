import { Settings } from '../models/Settings.js';
import { env } from '../config/env.js';

async function getOrInitSettings() {
  let doc = await Settings.findOne({ profileKey: 'default' });
  if (!doc) {
    const defaultIceServers = [
      {
        urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'],
        username: '',
        credential: '',
      },
    ];
    if (env.defaultTurnUrl) {
      defaultIceServers.push({
        urls: [env.defaultTurnUrl],
        username: env.defaultTurnUsername,
        credential: env.defaultTurnCredential,
      });
    }
    doc = await Settings.create({
      profileKey: 'default',
      publicBaseUrl: env.publicAppUrl,
      iceServers: defaultIceServers,
    });
  }
  return doc;
}

export async function getSettings(_req, res, next) {
  try {
    const settings = await getOrInitSettings();
    return res.json({
      success: true,
      settings,
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateSettings(req, res, next) {
  try {
    const updates = req.validatedBody;
    const current = await getOrInitSettings();
    Object.assign(current, updates);
    await current.save();

    return res.json({
      success: true,
      settings: current,
    });
  } catch (err) {
    return next(err);
  }
}
