const legacy = new URLSearchParams(location.search).get('activity') === 'restaurant';
if (legacy) await import('./app.mjs');
else await import('./food-workspace.mjs?v=excel-batch1');
