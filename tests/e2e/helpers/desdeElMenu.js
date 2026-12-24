// Lo que en el inicio está adentro del menú «⋯» de la fila: se abre el menú y se elige.
export async function desdeElMenu(page, cliente, boton) {
  const fila = page.locator('.home-table__row', { hasText: cliente });
  await fila.locator('.js-menu-btn').click();
  await fila.locator(boton).click();
}
