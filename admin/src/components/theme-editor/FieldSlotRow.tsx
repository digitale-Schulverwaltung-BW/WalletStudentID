import { useController, type Control } from 'react-hook-form';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { STUDENT_FIELD_OPTIONS, type FormValues, type PositionName } from './theme-form-utils';

interface FieldSlotRowProps {
  control: Control<FormValues>;
  positionName: PositionName;
  index: number;
  onRemove: () => void;
}

export function FieldSlotRow({ control, positionName, index, onRemove }: FieldSlotRowProps) {
  const { field: fieldController } = useController({
    control,
    name: `${positionName}.${index}.field`,
  });

  const { field: labelController } = useController({
    control,
    name: `${positionName}.${index}.label`,
  });

  return (
    <div className="flex items-center gap-2">
      <select
        value={fieldController.value}
        onChange={fieldController.onChange}
        onBlur={fieldController.onBlur}
        ref={fieldController.ref}
        className="flex h-9 rounded-lg border border-border bg-card px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:border-primary/50"
      >
        {STUDENT_FIELD_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>

      <Input
        value={labelController.value}
        onChange={labelController.onChange}
        onBlur={labelController.onBlur}
        ref={labelController.ref}
        placeholder="Auto (e.g. First Name)"
        className="flex-1"
      />

      <Button variant="ghost" size="sm" type="button" onClick={onRemove}>
        ✕
      </Button>
    </div>
  );
}
