-----------------------------------------------------------------------
--  MAST-web: stub para compilar MAST a wasm32-wasip1 con GNAT-LLVM.
--
--  El cuerpo original usa "select ... then abort" (restringido en WASI).
--  Este stub sustituye SOLO el cuerpo durante el build en
--  build/mast-src/; el submódulo third_party/mast no se modifica.
--
--  La herramienta HOSPA de asignación de parámetros no se expone en la
--  interfaz web. Si se invoca, falla de forma explícita.
-----------------------------------------------------------------------
package body Mast.Linear_Scheduling_Parameters_Assignment_Tools is

   procedure HOSPA
     (The_System : in out Mast.Systems.System;
      The_Tool   : Mast.Tools.Worst_Case_Analysis_Tool;
      Verbose    : in Boolean := True)
   is
      pragma Unreferenced (The_System, The_Tool, Verbose);
   begin
      raise Program_Error with
        "HOSPA is not available in the WebAssembly build";
   end HOSPA;

end Mast.Linear_Scheduling_Parameters_Assignment_Tools;
