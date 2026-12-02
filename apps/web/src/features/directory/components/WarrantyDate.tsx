import { Badge } from "../../../components/ui/Page";
import { formatDate } from "../../../lib/format";

const isPast = (value: string) => new Date(value).getTime() < Date.now();

// The same expired marker in the asset list and on the asset page.
export default function WarrantyDate({ value }: { value?: string | null }) {
  const expired = value ? isPast(value) : false;

  return (
    <span>
      {formatDate(value)} {expired && <Badge value="Expired" />}
    </span>
  );
}
