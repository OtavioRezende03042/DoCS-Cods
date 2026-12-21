"use strict";

const cron = require("node-cron");
const webPush = require("web-push");
const { DateTime } = require("luxon");

function iniciarAgendador(db, dependencias = {}) {
  const executar = dependencias.executar || (() => {});
  const horario = dependencias.horario || "08:00";

  const [hora, minuto] = horario.split(":").map(Number);
  const tarefas = [
    cron.schedule(`${minuto} ${hora} * * *`, executar, { timezone: "America/Sao_Paulo" }),
    cron.schedule("0 12 * * *", executar, { timezone: "America/Sao_Paulo" }),
    cron.schedule("0 17 * * *", executar, { timezone: "America/Sao_Paulo" })
  ];

  return tarefas;
}

module.exports = { iniciarAgendador };
