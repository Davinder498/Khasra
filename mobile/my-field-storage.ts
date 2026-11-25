import { File, Paths } from 'expo-file-system';
import type { FieldStorage } from '../shared/my-fields';

const savedFieldsFile = () => new File(Paths.document, 'kisaan-my-fields.json');

export const fieldStorage: FieldStorage = {
  read() {
    const file = savedFieldsFile();
    return file.exists ? file.textSync() : null;
  },
  write(data) {
    const temporary = new File(Paths.document, 'kisaan-my-fields.tmp');
    temporary.create({ overwrite: true });
    temporary.write(data);
    temporary.moveSync(savedFieldsFile(), { overwrite: true });
  },
};
