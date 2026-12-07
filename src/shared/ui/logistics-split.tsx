import { useFormat } from "@/shared/hooks/use-format";
import { cn } from "@/shared/lib/cn";

type LogisticsDebt = { logistics: { id: number; name: string }; closingDebt: number };

type LogisticsSplitProps = {
  label: string;
  items: readonly LogisticsDebt[];
  className?: string;
};

/**
 * Bosh kuryerlardagi qarz logistikalar bo'yicha (javob 208 F6): har logistika nomi va server soni.
 * Panel qo'shmaydi; ro'yxat bo'sh bo'lsa (eski backend) — hech narsa chizilmaydi.
 */
export const LogisticsSplit = ({ label, items, className }: LogisticsSplitProps) => {
  const format = useFormat();
  if (items.length === 0) return null;
  return (
    <div className={cn("text-xs", className)}>
      <p className="text-ink-3">{label}</p>
      <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        {items.map((item) => (
          <li key={item.logistics.id} className="flex items-baseline gap-1.5">
            <span className="text-ink-2">{item.logistics.name}</span>
            <span className="num font-semibold">{format.money(item.closingDebt)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};
