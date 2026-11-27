-- Photos are never erased or altered (same rule as the « files » table).
CREATE TRIGGER file_blobs_no_update BEFORE UPDATE ON file_blobs FOR EACH ROW EXECUTE FUNCTION forbid_change('Une photo ne peut pas être modifiée');
--> statement-breakpoint
CREATE TRIGGER file_blobs_no_delete BEFORE DELETE ON file_blobs FOR EACH ROW EXECUTE FUNCTION forbid_change('Une photo ne peut pas être supprimée');
