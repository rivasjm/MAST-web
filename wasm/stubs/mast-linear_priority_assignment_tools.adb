-----------------------------------------------------------------------
--  MAST-web: stub para compilar MAST a wasm32-wasip1 con GNAT-LLVM.
--
--  El cuerpo original usa Ada.Numerics.Discrete_Random (no disponible en
--  el runtime rts-wasm-wasi-eh) y "select ... then abort" (restringido en
--  WASI). Este stub sustituye SOLO el cuerpo durante el build en
--  build/mast-src/; el submódulo third_party/mast no se modifica.
--
--  La herramienta de asignación de prioridades (annealing) no se expone
--  en la interfaz web. Si se invoca, falla de forma explícita.
-----------------------------------------------------------------------
package body Mast.Linear_Priority_Assignment_Tools is

   procedure Simulated_Annealing
     (The_System : in out Mast.Systems.System;
      The_Tool   : Mast.Tools.Worst_Case_Analysis_Tool;
      Verbose    : Boolean := True)
   is
      pragma Unreferenced (The_System, The_Tool, Verbose);
   begin
      raise Program_Error with
        "Simulated_Annealing is not available in the WebAssembly build";
   end Simulated_Annealing;

end Mast.Linear_Priority_Assignment_Tools;
