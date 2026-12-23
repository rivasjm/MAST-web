-----------------------------------------------------------------------
--  MAST-web: stub to compile MAST to wasm32-wasip1 with GNAT-LLVM.
--
--  The original body uses Ada.Numerics.Discrete_Random (not available in
--  the rts-wasm-wasi-eh runtime) and "select ... then abort" (restricted
--  in WASI). This stub replaces ONLY the body during the build in
--  build/mast-src/; the third_party/mast submodule is not modified.
--
--  The priority assignment tool (annealing) is not exposed in the web
--  interface. If invoked, it fails explicitly.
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
