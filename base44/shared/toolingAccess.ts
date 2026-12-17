export const reply = (error, status) => Response.json({ error }, { status });
export const statusOf = (e) => e?.status || e?.response?.status;
export const authUser = (client) => client.auth.me().catch(e => statusOf(e) === 401 ? null : Promise.reject(e));
export async function accessProject(client, user, projectId) {
  const project = (await client.entities.ProtoProject.filter({ id: projectId }, '-created_date', 1))[0];
  return project?.tenant_id && (user.account_tier === 'master' || project.tenant_id === user.tenant_id) ? project : null;
}
export const privateUri = (s) => typeof s === 'string' && s.length <= 1024 && /^[\w:/.-]+$/.test(s) && !/^https?:|^\/\/|\.\./i.test(s);