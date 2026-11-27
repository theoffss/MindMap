// Retour arrière seulement : depuis la v0.0.13, MindMap tourne sous systemd (deploy/mindmap.service,
// procédure deploy/SYSTEMD.md). Ne pas lancer MindMap avec PM2 en même temps que le service (conflit sur le port 5010).
module.exports = {
  apps: [
    {
      name: 'MindMap',
      script: 'server.cjs',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '1G',
      env: {
        PORT: 5010,
        NODE_ENV: 'production'
      }
    }
  ]
};
