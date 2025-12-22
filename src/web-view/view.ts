import { EventEmitter } from "events";
import type { BedrockClientBase } from "../client/bedrock-client-base.ts";
import { Server, Socket, type DefaultEventsMap } from "socket.io";
import { WorldView } from "./world-wiew.ts";
import express from "express";
import { createServer } from "http";
import compression from "compression";
import path from "node:path";
import { Vec3 } from "vec3";
import { BlockConverter } from "./block-converter.ts";

const NAMED_ENTITY_HEIGHT = 1.62;
const NAMED_ENTITY_WIDTH = 0.6;
const CROUCH_HEIGHT = NAMED_ENTITY_HEIGHT - 0.08;

export function setupWebView(client: BedrockClientBase, { viewDistance = 6, firstPerson = false, port = 3000, prefix = "" }) {
  (BigInt as any).prototype.toJSON = function () {
    return this.toString();
  };
  const app = express();
  const http = createServer(app);
  const io: Server = new Server(http, { path: "/socket.io" });
  app.use(compression());
  app.use("/", express.static(path.resolve("node_modules", "prismarine-viewer", "public")));
  const sockets: Socket<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, any>[] = [];
  const primitives: any = {};
  const viewer: EventEmitter = new EventEmitter();

  io.on("connection", (socket) => {
    socket.emit("version", "1.21.4");
    sockets.push(socket);

    const converter = new BlockConverter("1.21.4", client);
    const worldView = new WorldView(client.state.world.world, converter, viewDistance, client.state.entities.entity.position, socket);
    worldView.init(client.state.entities.entity.position);

    worldView.on("blockClicked", (block, face, button) => {
      viewer.emit("blockClicked", block, face, button);
    });

    for (const id in primitives) {
      socket.emit("primitive", primitives[id]);
    }

    let pos = new Vec3(0, -200, 0);
    function botPosition() {
      if (client.state.entities.entity.position.x == pos.x && client.state.entities.entity.position.y == pos.y && client.state.entities.entity.position.z == pos.z) {
        return;
      }

      const packet: any = {
        pos: {
          x: client.state.entities.entity.position.x,
          y: client.state.entities.entity.position.y - NAMED_ENTITY_HEIGHT,
          z: client.state.entities.entity.position.z,
        },
        yaw: client.state.entities.entity.yaw,
        addMesh: true,
      };
      if (firstPerson) {
        packet.pitch = client.state.entities.entity.pitch;
      }
      socket.emit("position", packet);
      worldView.updatePosition(client.state.entities.entity.position);
    }

    client.clientEvents.on("move", botPosition);
    botPosition();
    worldView.listenToBot(client);
    socket.on("disconnect", () => {
      client.clientEvents.removeListener("move", botPosition);
      worldView.removeListenersFromBot(client);
      sockets.splice(sockets.indexOf(socket), 1);
    });
    pos.set(client.state.entities.entity.position.x, client.state.entities.entity.position.y, client.state.entities.entity.position.z);
  });

  http.listen(port, () => {
    console.log(`Prismarine viewer web server running on *:${port}`);
  });
}
