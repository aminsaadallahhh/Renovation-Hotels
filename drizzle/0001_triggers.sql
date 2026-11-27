-- Append-only rules: the audit log and inspections can never be modified or deleted, even directly in the database.
-- Photos, proofs and defects are never deleted (a defect is cancelled with a reason).
CREATE OR REPLACE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '%', TG_ARGV[0];
END $$;
--> statement-breakpoint
CREATE TRIGGER activity_logs_no_update BEFORE UPDATE ON activity_logs FOR EACH ROW EXECUTE FUNCTION forbid_change('Le journal d''audit ne peut pas être modifié');
--> statement-breakpoint
CREATE TRIGGER activity_logs_no_delete BEFORE DELETE ON activity_logs FOR EACH ROW EXECUTE FUNCTION forbid_change('Le journal d''audit ne peut pas être supprimé');
--> statement-breakpoint
CREATE TRIGGER room_inspections_no_update BEFORE UPDATE ON room_inspections FOR EACH ROW EXECUTE FUNCTION forbid_change('Une inspection ne peut pas être modifiée');
--> statement-breakpoint
CREATE TRIGGER room_inspections_no_delete BEFORE DELETE ON room_inspections FOR EACH ROW EXECUTE FUNCTION forbid_change('Une inspection ne peut pas être supprimée');
--> statement-breakpoint
CREATE TRIGGER files_no_delete BEFORE DELETE ON files FOR EACH ROW EXECUTE FUNCTION forbid_change('Une photo ne peut pas être supprimée');
--> statement-breakpoint
CREATE TRIGGER defect_photos_no_delete BEFORE DELETE ON defect_photos FOR EACH ROW EXECUTE FUNCTION forbid_change('Une photo de défaut ne peut pas être supprimée');
--> statement-breakpoint
CREATE TRIGGER defects_no_delete BEFORE DELETE ON defects FOR EACH ROW EXECUTE FUNCTION forbid_change('Un défaut ne peut pas être supprimé : annulez-le avec un motif');
--> statement-breakpoint
CREATE TRIGGER defect_proofs_no_update BEFORE UPDATE ON defect_proofs FOR EACH ROW EXECUTE FUNCTION forbid_change('Preuves non modifiables');
--> statement-breakpoint
CREATE TRIGGER defect_proofs_no_delete BEFORE DELETE ON defect_proofs FOR EACH ROW EXECUTE FUNCTION forbid_change('Preuves non supprimables');
--> statement-breakpoint

-- Google Sheet: any change to what a room's Sheet row shows marks the room "to send".
-- The sync itself changes sheet_synced_at, so its own writes do not trigger a new send.
CREATE OR REPLACE FUNCTION rooms_mark_dirty() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.sheet_synced_at IS NOT DISTINCT FROM OLD.sheet_synced_at AND (
       NEW.number IS DISTINCT FROM OLD.number OR NEW.floor_id IS DISTINCT FROM OLD.floor_id
    OR NEW.type IS DISTINCT FROM OLD.type OR NEW.block_code IS DISTINCT FROM OLD.block_code
    OR NEW.survey IS DISTINCT FROM OLD.survey OR NEW.archived_at IS DISTINCT FROM OLD.archived_at
    OR NEW.pas_ouverte IS DISTINCT FROM OLD.pas_ouverte) THEN
    NEW.sheet_dirty := true;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER rooms_sheet_dirty BEFORE UPDATE ON rooms FOR EACH ROW EXECUTE FUNCTION rooms_mark_dirty();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION floors_mark_dirty() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.level IS DISTINCT FROM OLD.level THEN UPDATE rooms SET sheet_dirty = true WHERE floor_id = NEW.id; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER floors_sheet_dirty AFTER UPDATE ON floors FOR EACH ROW EXECUTE FUNCTION floors_mark_dirty();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION blocks_mark_dirty() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.label IS DISTINCT FROM OLD.label OR NEW.phase IS DISTINCT FROM OLD.phase THEN
    UPDATE rooms SET sheet_dirty = true WHERE block_code = NEW.code;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER blocks_sheet_dirty AFTER UPDATE ON blocks FOR EACH ROW EXECUTE FUNCTION blocks_mark_dirty();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION types_mark_dirty() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.label IS DISTINCT FROM OLD.label OR NEW.surface IS DISTINCT FROM OLD.surface THEN
    UPDATE rooms SET sheet_dirty = true WHERE type = NEW.code AND project_id = NEW.project_id;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER types_sheet_dirty AFTER UPDATE ON room_types FOR EACH ROW EXECUTE FUNCTION types_mark_dirty();
--> statement-breakpoint

-- A defect added, changed or closed changes the "Observations" of the room's Sheet row.
CREATE OR REPLACE FUNCTION defects_mark_dirty() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.title IS DISTINCT FROM OLD.title OR NEW.description IS DISTINCT FROM OLD.description
     OR NEW.status IS DISTINCT FROM OLD.status OR NEW.category_code IS DISTINCT FROM OLD.category_code THEN
    UPDATE rooms SET sheet_dirty = true WHERE id = NEW.room_id;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER defects_sheet_dirty AFTER INSERT OR UPDATE ON defects FOR EACH ROW EXECUTE FUNCTION defects_mark_dirty();
