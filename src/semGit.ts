/** O erro do git diz que a pasta não é um repositório (a mensagem vem no idioma do sistema). */
export function semGit(erro: string): boolean {
  return /not a git repository|não é um (re)?reposit[óo]rio/i.test(erro);
}
