// GENERATED vendor copy of validateSealedEnvelope from
// msr-4096/backend96/protect96.mjs (canonical). Regenerate on change;
// parity test in security96/worker/test_worker.mjs compares verdicts.
// Backend validates the sealed envelope only; it can never decrypt
// customer data. Stores nothing.
export const SEALED_SUITE_ID = '96-NEON-1';
export const SEALED_BUCKETS = Object.freeze([1024, 4096, 16384, 65536, 262144]);
export const SEALED_FIELDS = Object.freeze([
  'record_id', 'account_ref', 'product', 'suite_id', 'epoch', 'size_bucket',
  'ciphertext', 'wrapped_dek_owner', 'wrapped_dek_recovery', 'version',
  'created_minute',
]);

const deny = (reason) => ({ allowed: false, reason });
const ok = (extra = {}) => ({ allowed: true, ...extra });

const B64URL = /^[A-Za-z0-9_-]+$/;
function b64urlLength(s) {
  if (typeof s !== 'string' || !B64URL.test(s) || s.length % 4 === 1) return -1;
  return Math.floor((s.length * 3) / 4) -
    (s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0);
}

// Exact sealed-row validation: the only shape a product database may
// store. Ciphertext length must equal nonce(12)+tag(16)+size_bucket and
// wrapped keys nonce(12)+tag(16)+key(32), so a row cannot smuggle
// plaintext in an oversized or extra field.
export function validateSealedEnvelope(row, { product, accountRef } = {}) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return deny('envelope_not_object');
  for (const k of Object.keys(row))
    if (!SEALED_FIELDS.includes(k)) return deny(`envelope_unknown_field:${k}`);
  for (const k of SEALED_FIELDS)
    if (!(k in row)) return deny(`envelope_missing_field:${k}`);
  if (row.product !== product) return deny('envelope_cross_product');
  if (accountRef !== undefined && row.account_ref !== accountRef)
    return deny('envelope_account_mismatch');
  if (row.suite_id !== SEALED_SUITE_ID) return deny('envelope_unknown_suite');
  if (row.version !== 1) return deny('envelope_bad_version');
  if (!Number.isInteger(row.epoch) || row.epoch < 1) return deny('envelope_bad_epoch');
  if (!SEALED_BUCKETS.includes(row.size_bucket)) return deny('envelope_bad_bucket');
  if (typeof row.record_id !== 'string' || !B64URL.test(row.record_id) ||
      row.record_id.length < 16 || row.record_id.length > 64)
    return deny('envelope_bad_record_id');
  if (typeof row.account_ref !== 'string' || !B64URL.test(row.account_ref) ||
      row.account_ref.length < 16 || row.account_ref.length > 128)
    return deny('envelope_bad_account_ref');
  if (b64urlLength(row.ciphertext) !== 12 + 16 + row.size_bucket)
    return deny('envelope_ciphertext_size_mismatch');
  if (b64urlLength(row.wrapped_dek_owner) !== 12 + 16 + 32)
    return deny('envelope_wrapped_key_size_mismatch');
  if (row.wrapped_dek_recovery !== null &&
      b64urlLength(row.wrapped_dek_recovery) !== 12 + 16 + 32)
    return deny('envelope_recovery_wrap_size_mismatch');
  if (!Number.isInteger(row.created_minute) || row.created_minute < 0)
    return deny('envelope_bad_created_minute');
  return ok();
}

