import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MAX_QUERY_LENGTH } from "@/lib/catalog/public";

// A plain GET form: works without JavaScript. `action` decides where results show.
export function SearchForm({
  action,
  defaultValue,
  label = "Search products",
  className,
}: {
  action: string;
  defaultValue?: string | null;
  label?: string;
  className?: string;
}) {
  return (
    <form action={action} method="get" role="search" className={className}>
      <div className="flex gap-2">
        <Input
          type="search"
          name="q"
          aria-label={label}
          placeholder={label}
          defaultValue={defaultValue ?? ""}
          maxLength={MAX_QUERY_LENGTH}
        />
        <Button type="submit" variant="outline">
          Search
        </Button>
      </div>
    </form>
  );
}
