// Lógica de esta página. Importar las peticiones desde ../../api/.
// Las peticiones fetch se implementarán en los módulos API.
import { redirectIfAuthenticated } from '../../auth/guards.js';

redirectIfAuthenticated();
