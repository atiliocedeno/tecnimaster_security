export async function pendingCases(db){
 const result=await db.query(`SELECT m.id,m.period,m.original,m.issues,m.review_version,
 coalesce((SELECT json_agg(json_build_object('actor',l.actor,'at',l.created_at,'detail',l.detail) ORDER BY l.revision DESC)
 FROM monthly_review_log l WHERE l.record_id=m.id),'[]') AS history
 FROM monthly_records m WHERE m.client_id IS NULL ORDER BY m.period DESC,m.source_row`);
 return result.rows;
}
