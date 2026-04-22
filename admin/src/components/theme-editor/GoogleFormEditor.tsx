import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  STUDENT_FIELD_OPTIONS,
  STATIC_TEXT_SENTINEL,
  COMBINED_FIELD_SENTINEL,
  DEFAULT_SLOT,
  type SlotValue,
} from './theme-form-utils';
import type { StudentFieldName } from '@/lib/preview/types';

// ---------------------------------------------------------------------------
// Inline slot row — plain state, no RHF
// ---------------------------------------------------------------------------

interface SlotRowProps {
  slot: SlotValue;
  onChange: (s: SlotValue) => void;
  onRemove: () => void;
}

function SlotRow({ slot, onChange, onRemove }: SlotRowProps) {
  const isText = slot.field === STATIC_TEXT_SENTINEL;

  // Combined fields are read-only — show inline badge, no editing
  if (slot.field === COMBINED_FIELD_SENTINEL) {
    return (
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border/60 bg-muted/50 text-sm">
        {slot.label && <span className="font-medium shrink-0">{slot.label}</span>}
        <span className="text-muted-foreground">{(slot.fields ?? []).join(' + ')}</span>
        <span className="ml-auto text-xs text-muted-foreground/60 italic shrink-0">combined — edit in JSON</span>
        <Button variant="ghost" size="sm" type="button" onClick={onRemove}>✕</Button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <select
        value={slot.field}
        onChange={(e) => onChange({ ...slot, field: e.target.value as StudentFieldName | typeof STATIC_TEXT_SENTINEL })}
        className="flex h-9 rounded-lg border border-border bg-card px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:border-primary/50"
      >
        {STUDENT_FIELD_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>

      <Input
        value={slot.label}
        onChange={(e) => onChange({ ...slot, label: e.target.value })}
        placeholder={isText ? 'Label (optional)' : 'Auto (e.g. First Name)'}
        className="flex-1"
      />

      {isText && (
        <Input
          value={slot.text ?? ''}
          onChange={(e) => onChange({ ...slot, text: e.target.value })}
          placeholder="Text value"
          className="flex-1"
        />
      )}

      <Button variant="ghost" size="sm" type="button" onClick={onRemove}>✕</Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Single-slot section (header / subheader)
// ---------------------------------------------------------------------------

interface SingleSlotSectionProps {
  label: string;
  slot: SlotValue | null;
  onChange: (s: SlotValue | null) => void;
}

function SingleSlotSection({ label, slot, onChange }: SingleSlotSectionProps) {
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-3">
        <span className="w-24 text-sm font-medium shrink-0">{label}</span>
        {slot ? (
          <SlotRow slot={slot} onChange={onChange} onRemove={() => onChange(null)} />
        ) : (
          <Button
            variant="outline"
            size="sm"
            type="button"
            onClick={() => onChange({ ...DEFAULT_SLOT })}
          >
            + Add
          </Button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// GoogleFormEditor
// ---------------------------------------------------------------------------

export interface GoogleFormEditorProps {
  gHeader:    SlotValue | null;
  gSubheader: SlotValue | null;
  gRows:      SlotValue[][];
  gDetails:   SlotValue[];
  onGHeaderChange:    (s: SlotValue | null) => void;
  onGSubheaderChange: (s: SlotValue | null) => void;
  onGRowsChange:      (rows: SlotValue[][]) => void;
  onGDetailsChange:   (details: SlotValue[]) => void;
}

export function GoogleFormEditor({
  gHeader,
  gSubheader,
  gRows,
  gDetails,
  onGHeaderChange,
  onGSubheaderChange,
  onGRowsChange,
  onGDetailsChange,
}: GoogleFormEditorProps) {

  // ── Rows helpers ──────────────────────────────────────────────────────────

  function updateRowField(r: number, c: number, slot: SlotValue) {
    const next = gRows.map((row, ri) =>
      ri === r ? row.map((col, ci) => (ci === c ? slot : col)) : row,
    );
    onGRowsChange(next);
  }

  function removeRowField(r: number, c: number) {
    const row = gRows[r].filter((_, ci) => ci !== c);
    if (row.length === 0) {
      onGRowsChange(gRows.filter((_, ri) => ri !== r));
    } else {
      onGRowsChange(gRows.map((orig, ri) => (ri === r ? row : orig)));
    }
  }

  function addColToRow(r: number) {
    onGRowsChange(gRows.map((row, ri) => (ri === r ? [...row, { ...DEFAULT_SLOT }] : row)));
  }

  function addRow() {
    onGRowsChange([...gRows, [{ ...DEFAULT_SLOT }]]);
  }

  // ── Details helpers ───────────────────────────────────────────────────────

  function updateDetail(i: number, slot: SlotValue) {
    onGDetailsChange(gDetails.map((d, di) => (di === i ? slot : d)));
  }

  function removeDetail(i: number) {
    onGDetailsChange(gDetails.filter((_, di) => di !== i));
  }

  // ─────────────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      {/* Card face: header / subheader */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
          Card Face
        </h3>
        <SingleSlotSection label="Header"    slot={gHeader}    onChange={onGHeaderChange} />
        <SingleSlotSection label="Subheader" slot={gSubheader} onChange={onGSubheaderChange} />
      </section>

      {/* Card face rows (up to 3) */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
          Card Face Rows{' '}
          <span className="font-normal normal-case">
            <span className={gRows.length >= 3 ? 'text-amber-500' : ''}>
              {gRows.length} / 3
            </span>
          </span>
        </h3>

        {gRows.map((row, r) => (
          <div key={r} className="space-y-1 pl-2 border-l-2 border-border">
            <p className="text-xs text-muted-foreground">Row {r + 1} ({row.length}/3 cols)</p>
            {row.map((slot, c) => (
              <SlotRow
                key={c}
                slot={slot}
                onChange={(s) => updateRowField(r, c, s)}
                onRemove={() => removeRowField(r, c)}
              />
            ))}
            {row.length < 3 && (
              <Button variant="ghost" size="sm" type="button" onClick={() => addColToRow(r)}>
                + Add column
              </Button>
            )}
          </div>
        ))}

        {gRows.length < 3 && (
          <Button variant="outline" size="sm" type="button" onClick={addRow}>
            + Add row
          </Button>
        )}
      </section>

      {/* Details section */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
          Details{' '}
          <span className="font-normal normal-case text-muted-foreground">
            (shown after tapping Details)
          </span>
        </h3>

        {gDetails.map((slot, i) => (
          <SlotRow
            key={i}
            slot={slot}
            onChange={(s) => updateDetail(i, s)}
            onRemove={() => removeDetail(i)}
          />
        ))}

        <Button
          variant="outline"
          size="sm"
          type="button"
          onClick={() => onGDetailsChange([...gDetails, { ...DEFAULT_SLOT }])}
        >
          + Add field
        </Button>
      </section>
    </div>
  );
}
