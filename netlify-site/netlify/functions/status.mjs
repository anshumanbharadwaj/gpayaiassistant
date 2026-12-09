export const config = { path: '/api/status' };

export default async function(request) {
  if (request.method !== 'GET') return Response.json({error:'Method not allowed'}, {status:405});
  const configured = Boolean(process.env.ELEVENLABS_API_KEY);
  return Response.json({
    ttsProvider: configured ? 'elevenlabs' : 'browser',
    sttProvider: configured ? 'elevenlabs' : 'browser',
    llmProvider: 'deterministic',
    localWorkerInstalled: false,
    sarvamConfigured: false,
    elevenLabsConfigured: configured,
    openaiConfigured: false,
    anthropicConfigured: false,
    availableTts: configured ? ['elevenlabs','browser'] : ['browser'],
    availableStt: configured ? ['elevenlabs','browser'] : ['browser'],
    availableLlm: ['deterministic'],
    languages: ['as','hi','en'],
    simulated: true
  });
}
