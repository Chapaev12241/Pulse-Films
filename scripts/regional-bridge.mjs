import {createGateway} from '../deploy/gateway/server.mjs';
createGateway({staticRoot:new URL('../web/',import.meta.url),publicOrigin:'https://pulse-films-arisha-ftrr-ekzj.onreza.app'}).listen(18882,'127.0.0.1');
