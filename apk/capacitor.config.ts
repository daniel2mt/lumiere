import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.lumiere.daniel',
  appName: 'Lumière',
  webDir: 'www',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    Camera: {
      // Permissões pedidas em tempo de execução, quando o usuário usa a câmera.
    },
  },
};

export default config;
