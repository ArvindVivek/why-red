// A registry host that accepts connections and never answers, the way an overloaded npm mirror behaves.
// Docker Desktop answers unroutable addresses (such as 10.255.255.1) with ECONNREFUSED after about 75 s
// instead of letting the request hang, so the npm-timeout capture points npm here instead. The npm
// output captured against it (its socket timeout error) is real.
import net from 'node:net';

const PORT = Number(process.env.PORT ?? 80);
const held = new Set();
net
  .createServer((socket) => {
    held.add(socket);
    socket.on('error', () => held.delete(socket));
    socket.on('close', () => held.delete(socket));
  })
  .listen(PORT, () => console.log(`tarpit listening on ${PORT}`));
