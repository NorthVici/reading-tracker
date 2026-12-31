import { ensureLocalDb } from '../index.js';
import { LocalApiError } from '../errors.js';

export async function deletePurchase(id) {
  const db = await ensureLocalDb();
  const result = db.prepare('DELETE FROM purchases WHERE id = ?').run(id);
  if (result.changes === 0) throw new LocalApiError(404, 'Purchase not found');
  return null;
}
