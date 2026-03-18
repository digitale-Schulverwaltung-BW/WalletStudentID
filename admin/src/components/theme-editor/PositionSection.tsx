import { type Control, type FieldArrayWithId } from 'react-hook-form';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FieldSlotRow } from './FieldSlotRow';
import { type CombinedSlotEntry, type FormValues, type PositionName } from './theme-form-utils';

interface PositionSectionProps {
  title: string;
  positionName: PositionName;
  cap: number;
  fields: FieldArrayWithId<FormValues>[];
  combinedSlots: CombinedSlotEntry[];
  control: Control<FormValues>;
  onAppend: () => void;
  onRemove: (index: number) => void;
  disableAdd: boolean;
}

export function PositionSection({
  title,
  positionName,
  cap,
  fields,
  combinedSlots,
  control,
  onAppend,
  onRemove,
  disableAdd,
}: PositionSectionProps) {
  const capLabel = cap === Infinity ? '\u221e' : String(cap);
  const atCap = cap !== Infinity && fields.length >= cap;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <Badge
          label={`${fields.length} / ${capLabel}`}
          variant={atCap ? 'yellow' : 'neutral'}
        />
      </div>

      {combinedSlots.map((entry) => (
        <div
          key={entry.originalIndex}
          className="text-sm text-muted-foreground italic px-2 py-1 rounded border bg-muted"
        >
          Combined field — edit via JSON tab: {Array.isArray(entry.slot.fields) ? entry.slot.fields.join(', ') : String(entry.slot.fields)}
        </div>
      ))}

      {fields.map((f, i) => (
        <FieldSlotRow
          key={f.id}
          control={control}
          positionName={positionName}
          index={i}
          onRemove={() => onRemove(i)}
        />
      ))}

      <Button variant="outline" size="sm" type="button" onClick={onAppend} disabled={disableAdd}>
        + Add field
      </Button>
    </div>
  );
}
