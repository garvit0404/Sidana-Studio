import fs from 'fs';
import path from 'path';
import https from 'https';

const models = [
  'ssd_mobilenetv1/ssd_mobilenetv1_model-weights_manifest.json',
  'ssd_mobilenetv1/ssd_mobilenetv1_model-shard1',
  'ssd_mobilenetv1/ssd_mobilenetv1_model-shard2',
  'face_landmark_68/face_landmark_68_model-weights_manifest.json',
  'face_landmark_68/face_landmark_68_model-shard1',
  'face_recognition/face_recognition_model-weights_manifest.json',
  'face_recognition/face_recognition_model-shard1',
  'face_recognition/face_recognition_model-shard2'
];

const baseUrl = 'https://raw.githubusercontent.com/justadudewhohacks/face-api.js-models/refs/heads/master/';
const destDir = path.join(process.cwd(), 'src', 'models', 'face-api');

if (!fs.existsSync(destDir)) {
  fs.mkdirSync(destDir, { recursive: true });
}

const downloadFile = (fileName) => {
  const url = `${baseUrl}${fileName}`;
  const filePath = path.join(destDir, path.basename(fileName));
  const file = fs.createWriteStream(filePath);

  const options = {
    headers: {
      'User-Agent': 'Node.js'
    }
  };

  return new Promise((resolve, reject) => {
    https.get(url, options, (response) => {
      if (response.statusCode !== 200) {
        reject(new Error(`Failed to download ${fileName}: ${response.statusCode}`));
        return;
      }
      response.pipe(file);
      file.on('finish', () => {
        file.close();
        console.log(`Downloaded ${fileName}`);
        resolve();
      });
    }).on('error', (err) => {
      fs.unlink(filePath, () => {});
      reject(err);
    });
  });
};

const main = async () => {
  console.log('Starting model downloads...');
  try {
    for (const model of models) {
      await downloadFile(model);
    }
    console.log('All models downloaded successfully.');
  } catch (error) {
    console.error('Error downloading models:', error);
  }
};

main();
