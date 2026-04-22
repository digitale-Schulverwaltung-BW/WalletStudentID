import { type Control, type FieldArrayWithId } from 'react-hook-form';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Plus } from 'lucide-react';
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

  const hasRows = fields.length > 0 || combinedSlots.length > 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <Badge
          label={`${fields.length} / ${capLabel}`}
          variant={atCap ? 'yellow' : 'neutral'}
        />
        {/* Add button inline with header when no rows exist */}
        {!hasRows && (
          <Button variant="ghost" size="sm" type="button" onClick={onAppend} disabled={disableAdd} className="ml-auto h-7 text-xs text-muted-foreground">
            <Plus className="h-3 w-3" />
            Add field
          </Button>
        )}
      </div>

      {combinedSlots.map((entry) => (
        <div
          key={entry.originalIndex}
          className="flex items-center gap-2 text-sm px-3 py-1.5 rounded-lg border border-border/60 bg-muted/50"
        >
          {entry.slot.label && (
            <span className="font-medium shrink-0">{entry.slot.label}</span>
          )}
          <span className="text-muted-foreground">
            {entry.slot.fields.join(' + ')}
          </span>
          <span className="ml-auto text-xs text-muted-foreground/60 italic shrink-0">combined — edit in JSON</span>
        </div>
      ))}

      {fields.map((f, i) => (
        <div key={f.id} className="flex items-center gap-1">
          <div className="flex-1 min-w-0">
            <FieldSlotRow
              control={control}
              positionName={positionName}
              index={i}
              onRemove={() => onRemove(i)}
            />
          </div>
          {/* Add button sits after the last row's delete icon */}
          {i === fields.length - 1 && (
            <Button variant="ghost" size="icon" type="button" onClick={onAppend} disabled={disableAdd} className="h-8 w-8 shrink-0 text-muted-foreground" title="Add field">
              <Plus className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
