/**
 * The ONE uuid shape check: any RFC 4122 layout, either case — what a Postgres `uuid` column
 * accepts. A string that fails it can never match a uuid row, so a lookup answers "absent"
 * instead of sending it to the database (where it is a 500: invalid input syntax for type uuid).
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}
