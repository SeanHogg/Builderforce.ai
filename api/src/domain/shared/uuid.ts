/**
 * The uuid shape check the API's row lookups use: any RFC 4122 layout, either case — what a
 * Postgres `uuid` column accepts. A string that fails it can never match a uuid row, so a lookup
 * answers "absent" instead of sending it to the database (where it is a 500: invalid input syntax
 * for type uuid).
 *
 * It is not a second implementation: the one UUID check is `isLocalId` in
 * packages/local-first/src/entityId.ts (`check:entity-id-parsing`), named here for the API's
 * row-id call sites.
 */
export { isLocalId as isUuid } from '@builderforce/local-first';
