import { randomUUID } from 'expo-crypto';

import { resolveNote, signPhotoUrls, uploadTrailPhotos, type FeedPhoto, type Spot } from './community';
import type { PickedPhoto } from './pick-photos';
import { supabase } from './supabase';
import type { WorkType } from './work-types';

export { describeWork, parseHours, WORK_TYPES, type WorkType } from './work-types';

export type MaintenanceEntry = {
  id: string;
  trail_id: string;
  performed_on: string;
  work_types: WorkType[];
  description: string | null;
  hours: number | null;
  crew: string | null;
  /** Null once its author has deleted their account (and left their work for their groups). */
  created_by: string | null;
  created_at: string;
  profile: { display_name: string } | null;
  photos: FeedPhoto[];
};

/** A trail's work log, most recent work first, with signed photo addresses. */
export async function fetchMaintenance(trailId: string): Promise<MaintenanceEntry[]> {
  const { data, error } = await supabase
    .from('maintenance_logs')
    .select(
      'id, trail_id, performed_on, work_types, description, hours, crew, created_by, created_at, profile:profiles(display_name), photos(storage_path, width, height)',
    )
    .eq('trail_id', trailId)
    .order('performed_on', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  const entries = (data as unknown as MaintenanceEntry[]).map((e) => ({
    ...e,
    // numeric(6,2) arrives as a string.
    hours: e.hours == null ? null : Number(e.hours),
  }));
  const urls = await signPhotoUrls(entries.flatMap((e) => e.photos.map((p) => p.storage_path))).catch(
    () => new Map<string, string>(),
  );
  return entries.map((e) => ({ ...e, photos: e.photos.map((p) => ({ ...p, url: urls.get(p.storage_path) })) }));
}

export async function deleteMaintenance(id: string) {
  const { error } = await supabase.from('maintenance_logs').delete().eq('id', id);
  if (error) throw error;
}

export type NewWork = {
  trailId: string;
  /** "YYYY-MM-DD" */
  performedOn: string;
  workTypes: WorkType[];
  hours: number | null;
  crew: string;
  description: string;
  photos: PickedPhoto[];
  /** Where photos without their own GPS are placed. */
  spot: Spot;
  spotFromDevice: boolean;
  /** Reported issues (hazards, downed trees, washouts) this work cleared. */
  clearNoteIds: string[];
};

/** Logs a day of trail work, its photos, and marks the issues it fixed as cleared. */
export async function logMaintenance(userId: string, work: NewWork) {
  const id = randomUUID();
  const { error } = await supabase.from('maintenance_logs').insert({
    id,
    trail_id: work.trailId,
    performed_on: work.performedOn,
    work_types: work.workTypes,
    hours: work.hours,
    crew: work.crew.trim() || null,
    description: work.description.trim() || null,
  });
  if (error) throw error;

  await uploadTrailPhotos(userId, work.photos, {
    trailId: work.trailId,
    maintenanceLogId: id,
    spot: work.spot,
    spotFromDevice: work.spotFromDevice,
  });
  for (const noteId of work.clearNoteIds) await resolveNote(noteId);
}
