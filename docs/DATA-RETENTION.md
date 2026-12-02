# Data retention

## Removed automatically (hourly, by the worker)

| Data | Removed |
| --- | --- |
| Sessions | 7 days after expiry |
| Password reset tokens | 7 days after expiry |
| Idempotency records | When they expire (24 hours) |
| Delivered outbox events | 7 days after processing |

Push subscriptions are removed on sign-out, on password reset, and when the push service reports
them expired.

## Kept until deliberately removed

Work orders, assignments, inspections, reports, reviews, signatures, attachments, inventory
ledger and audit logs are business records. The application does not delete them
automatically. Evidence linked to a submitted report cannot be removed through the API.

## Third parties

When the integrations are configured:

- the email provider receives addresses, names and one-time links;
- browser vendors' push services carry notification text, encrypted for the receiving device;
- the routing server receives site and technician-base coordinates;
- Google Maps receives the coordinates or address of places shown on a map, including the
  technician base and site locations on the route plan.

## Personal data

Names, email addresses, phone numbers, customer contacts, signatures and photos may identify
people. Before real use, decide and record:

- how long each category is kept, according to the applicable law and customer contracts;
- how a deletion or access request is handled (deactivating a user stops access but keeps
  their name in history);
- that file storage and backups are encrypted and follow the same periods.

Browser-side copies (offline drafts, queued actions, cached jobs) are cleared on sign-out.
