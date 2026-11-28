import { X, Check } from 'lucide-react';
import type { Context, Drug } from '../../../../packages/core/types';
type Props = {
  context: Omit<Context, 'now'>;
  master: Drug[];
  update: (values: Partial<Omit<Context, 'now'>>) => void;
  onClose: () => void;
};
export function PrescriptionDialog({ context, master, update, onClose }: Props) {
  return (
    <div className="modal-backdrop">
      <section className="modal wide" role="dialog" aria-modal="true" aria-labelledby="rx-title">
        <div className="modal-heading">
          <div>
            <p className="eyebrow">CONTEXT THAT MATTERS</p>
            <h2 id="rx-title">Prescription & pack details</h2>
          </div>
          <button
            className="icon-button"
            aria-label="Close prescription details"
            onClick={() => onClose()}
          >
            <X size={21} />
          </button>
        </div>
        <p className="modal-intro">
          Enter what is on the prescription and the pack. Blank means not captured.
        </p>
        <div className="form-grid">
          <label>
            Operator identity
            <input
              value={context.operator}
              onChange={(e) => update({ operator: e.target.value })}
              placeholder="Pharmacist name / local ID"
              maxLength={80}
            />
          </label>
          <label>
            Prescription reference
            <input
              value={context.prescriptionRef}
              onChange={(e) => update({ prescriptionRef: e.target.value })}
              placeholder="Reference on the actual prescription"
              maxLength={100}
            />
          </label>
          <label className="full">
            Prescribed medicine
            <select
              aria-label="Prescribed medicine"
              value={context.prescriptionDrugId}
              onChange={(e) => update({ prescriptionDrugId: e.target.value })}
            >
              <option value="">Not captured</option>
              {master.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} · {d.strength}
                </option>
              ))}
            </select>
          </label>
          <label>
            Patient name
            <input
              value={context.patient}
              onChange={(e) => update({ patient: e.target.value })}
              placeholder="Required for H1 / X"
              maxLength={120}
            />
          </label>
          <label>
            Prescriber name
            <input
              value={context.prescriber}
              onChange={(e) => update({ prescriber: e.target.value })}
              placeholder="Required for H1 / X"
              maxLength={120}
            />
          </label>
          <label className="full">
            Prescriber address
            <input
              value={context.prescriberAddress}
              onChange={(e) => update({ prescriberAddress: e.target.value })}
              placeholder="Required for the H1 register"
              maxLength={300}
            />
          </label>
          <label>
            Units per strip
            <input
              type="number"
              min="1"
              max="200"
              value={context.packSize ?? ''}
              onChange={(e) => update({ packSize: e.target.value ? Number(e.target.value) : null })}
              placeholder="Read from the actual pack"
            />
          </label>
          <label>
            Label language
            <select
              aria-label="Label language"
              value={context.language}
              onChange={(e) => update({ language: e.target.value as 'en' | 'hi' })}
            >
              <option value="en">English</option>
              <option value="hi">Hindi + English</option>
            </select>
          </label>
          <label>
            Times per day
            <input
              type="number"
              min="1"
              max="24"
              value={context.timesPerDay ?? ''}
              onChange={(e) =>
                update({ timesPerDay: e.target.value ? Number(e.target.value) : null })
              }
              placeholder="From the prescription"
            />
          </label>
          <label>
            Duration in days
            <input
              type="number"
              min="1"
              max="365"
              value={context.durationDays ?? ''}
              onChange={(e) =>
                update({ durationDays: e.target.value ? Number(e.target.value) : null })
              }
              placeholder="From the prescription"
            />
          </label>
          <label className="full">
            Relation to food
            <select
              aria-label="Relation to food"
              value={context.food}
              onChange={(e) => update({ food: e.target.value as Context['food'] })}
            >
              <option value="unspecified">Not specified</option>
              <option value="after">After food</option>
              <option value="before">Before food</option>
              <option value="with">With food</option>
            </select>
          </label>
        </div>
        <div className="checkbox-list">
          <label>
            <input
              type="checkbox"
              checked={context.prescriptionSeen}
              onChange={(e) => update({ prescriptionSeen: e.target.checked })}
            />
            <span>I have seen the prescription and recorded its reference.</span>
          </label>
          <label>
            <input
              type="checkbox"
              checked={context.packReviewed}
              onChange={(e) => update({ packReviewed: e.target.checked })}
            />
            <span>I checked this medicine, strength, form and schedule against the pack.</span>
          </label>
          <label>
            <input
              type="checkbox"
              checked={context.prescriptionRetained}
              onChange={(e) => update({ prescriptionRetained: e.target.checked })}
            />
            <span>Schedule X: a prescription copy is retained in the shop’s separate file.</span>
          </label>
          <label>
            <input
              type="checkbox"
              checked={context.xLicenseConfirmed}
              onChange={(e) => update({ xLicenseConfirmed: e.target.checked })}
            />
            <span>Schedule X: the shop holds the required licence.</span>
          </label>
        </div>
        <div className="modal-footer">
          <span>These details are saved with the dispense.</span>
          <button className="primary-button" onClick={() => onClose()}>
            Apply details <Check size={16} />
          </button>
        </div>
      </section>
    </div>
  );
}
